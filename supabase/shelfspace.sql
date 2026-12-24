-- The BLK Shelf / ShelfSpace. Run once in the existing reader Supabase project.
-- No changes to accounts, reviews, shelves, or the book catalog.
begin;
create table if not exists public.blk_shelf_spaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9][a-z0-9_]{2,23}$'
    and handle not in ('admin','administrator','theblkshelf','moderator','support','official','blkshelf')),
  visibility text not null default 'private' check (visibility in ('private','public','link')),
  token uuid unique,
  card jsonb not null check (jsonb_typeof(card)='object' and octet_length(card::text) <= 400000),
  revision integer not null default 1,
  check ((visibility='link') = (token is not null))
);
alter table public.blk_shelf_spaces enable row level security;
revoke all on public.blk_shelf_spaces from public, anon, authenticated;
-- No table grants. Only these scoped RPCs can read/write data. No owner ID argument.
create or replace function public.blk_space_mine()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('handle',s.handle,'visibility',s.visibility,'card',s.card,
     'token',s.token,'revision',s.revision)
  from public.blk_shelf_spaces s where s.user_id = auth.uid();
$$;

create or replace function public.blk_space_save(
  p_handle text, p_visibility text, p_card jsonb, p_revision integer, p_rotate boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  oldrow public.blk_shelf_spaces%rowtype;
  link_id uuid;
  k text;
begin
  if uid is null then raise exception 'Login required'; end if;
  if p_card is not null and octet_length(p_card::text)>400000 then
    return jsonb_build_object('error','too_large');
  end if;
  if p_card is null or jsonb_typeof(p_card) <> 'object'
    or (p_card - array['name','bio','mood','genres','theme','font','pattern','avatar','banner','song','songTitle','now',
      'books','authors','quotes','extras','booksTitle','quotesTitle','authorsTitle','extraTitle']) <> '{}'::jsonb then
    return jsonb_build_object('error','invalid');
  end if;
  if coalesce(length(trim(p_card->>'name')),0) not between 1 and 40
    or position('@' in p_card->>'name') > 0 then
    return jsonb_build_object('error','invalid_name');
  end if;
  if p_card ? 'songTitle' and (jsonb_typeof(p_card->'songTitle') is distinct from 'string' or length(p_card->>'songTitle') > 120) then
    return jsonb_build_object('error','invalid_song_title');
  end if;
  foreach k in array array['books','authors','quotes','extras'] loop
    if jsonb_typeof(p_card->k) is distinct from 'array' or jsonb_array_length(p_card->k)>5 then
      return jsonb_build_object('error','invalid_' || k);
    end if;
  end loop;
  select * into oldrow from public.blk_shelf_spaces where user_id=uid for update;
  if p_revision is distinct from coalesce(oldrow.revision,0) then
    return jsonb_build_object('error','conflict');
  end if;
  if p_visibility='link' then
    link_id := case when oldrow.visibility='link' and not p_rotate then oldrow.token
                    else gen_random_uuid() end;
  end if;
  if oldrow.user_id is null then
    insert into public.blk_shelf_spaces(user_id,handle,visibility,card,token)
      values(uid,p_handle,p_visibility,p_card,link_id);
  else
    update public.blk_shelf_spaces set handle=p_handle,visibility=p_visibility,
      token=link_id,card=p_card,revision=revision+1 where user_id=uid;
  end if;
  return jsonb_build_object('revision',p_revision+1,'token',link_id);
exception when unique_violation then
  return jsonb_build_object('error','taken');
end;
$$;

-- A link-only profile cannot be looked up by username. Do not return its token.
create or replace function public.blk_space_shared(p_handle text, p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('handle',s.handle,'card',s.card)
    from public.blk_shelf_spaces s
    where (s.visibility='public' and s.handle=p_handle and p_token is null)
       or (s.visibility='link' and s.token=p_token and p_handle is null)
    limit 1;
$$;
revoke all on function public.blk_space_mine(),public.blk_space_save(text,text,jsonb,integer,boolean),
  public.blk_space_shared(text,uuid) from public,anon,authenticated;
grant execute on function public.blk_space_mine(),public.blk_space_save(text,text,jsonb,integer,boolean) to authenticated;
grant execute on function public.blk_space_shared(text,uuid) to anon,authenticated;
notify pgrst, 'reload schema';
commit;
