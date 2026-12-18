-- The BLK Shelf social update. Additive and safe to rerun after shelfspace.sql.
begin;
create unique index if not exists blk_space_unique_username_ci on public.blk_shelf_spaces(lower(handle));
create table if not exists public.blk_shelf_cousins (
  reader_id uuid not null references auth.users(id) on delete cascade,
  cousin_id uuid not null references auth.users(id) on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (reader_id,cousin_id), check(reader_id<>cousin_id)
);
create index if not exists blk_shelf_cousins_incoming on public.blk_shelf_cousins(cousin_id,accepted);
alter table public.blk_shelf_cousins enable row level security;
revoke all on public.blk_shelf_cousins from public,anon,authenticated;

-- Public search; signed-in exact username search can discover the existence of a
-- private username, not its name/card/token. Link-only profiles remain unlisted.
create or replace function public.blk_space_search(p_query text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('handle',handle,'name',name,'private',is_private) order by exact desc,handle),'[]'::jsonb)
  from (select s.handle,case when s.visibility='public' then s.card->>'name' else null end as name,
    s.visibility='private' as is_private, s.handle=lower(trim(p_query)) as exact
    from public.blk_shelf_spaces s
    where length(trim(p_query)) between 2 and 40 and
      ((s.visibility='public' and (strpos(s.handle,lower(trim(p_query)))>0 or strpos(lower(s.card->>'name'),lower(trim(p_query)))>0))
      or (s.visibility='private' and auth.uid() is not null and s.handle=lower(trim(p_query))))
    order by exact desc,s.handle limit 20) matches;
$$;

-- Private cards are visible only to their owner and approved cousins.
create or replace function public.blk_space_shared(p_handle text,p_token uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('handle',s.handle,'card',s.card)
  from public.blk_shelf_spaces s where
    (p_token is null and s.handle=p_handle and (
      s.visibility='public' or (s.visibility='private' and (s.user_id=auth.uid() or exists(
       select 1 from public.blk_shelf_cousins c where c.reader_id=auth.uid() and c.cousin_id=s.user_id and c.accepted)))))
    or (s.visibility='link' and s.token=p_token and p_handle is null) limit 1;
$$;

-- Relationships are directed, not reciprocal. No raw account IDs or link tokens.
create or replace function public.blk_cousins_list()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
   'mine',coalesce((select jsonb_agg(jsonb_build_object('handle',s.handle,'name',case when s.visibility='public' or c.accepted then s.card->>'name' else null end,'private',s.visibility='private','accepted',c.accepted) order by s.handle)
      from public.blk_shelf_cousins c join public.blk_shelf_spaces s on s.user_id=c.cousin_id
      where c.reader_id=auth.uid() and s.visibility<>'link'),'[]'::jsonb),
   'requests',coalesce((select jsonb_agg(jsonb_build_object('handle',s.handle,'name',case when s.visibility='public' then s.card->>'name' else null end,'private',s.visibility='private','accepted',false) order by s.handle)
      from public.blk_shelf_cousins c join public.blk_shelf_spaces s on s.user_id=c.reader_id
      where c.cousin_id=auth.uid() and not c.accepted and s.visibility<>'link'),'[]'::jsonb),
   'access',coalesce((select jsonb_agg(jsonb_build_object('handle',s.handle,'name',case when s.visibility='public' then s.card->>'name' else null end,'private',s.visibility='private','accepted',true) order by s.handle)
      from public.blk_shelf_cousins c join public.blk_shelf_spaces s on s.user_id=c.reader_id
      where c.cousin_id=auth.uid() and c.accepted),'[]'::jsonb));
$$;

create or replace function public.blk_cousins_change(p_handle text,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); target public.blk_shelf_spaces%rowtype; mine public.blk_shelf_spaces%rowtype;
begin
 if uid is null then return jsonb_build_object('error','login'); end if;
 select * into mine from public.blk_shelf_spaces where user_id=uid;
 if mine.user_id is null then return jsonb_build_object('error','profile'); end if;
 select * into target from public.blk_shelf_spaces where handle=p_handle for share;
 if target.user_id is null or target.user_id=uid then return jsonb_build_object('error','unavailable'); end if;
 if p_action='add' then
   if target.visibility='link' or mine.visibility='link' then return jsonb_build_object('error','unavailable'); end if;
   insert into public.blk_shelf_cousins(reader_id,cousin_id,accepted) values(uid,target.user_id,target.visibility='public')
   on conflict(reader_id,cousin_id) do update set accepted=public.blk_shelf_cousins.accepted or excluded.accepted;
 elsif p_action='accept' then
   update public.blk_shelf_cousins set accepted=true where reader_id=target.user_id and cousin_id=uid and not accepted;
 elsif p_action='remove' then
   delete from public.blk_shelf_cousins where reader_id=uid and cousin_id=target.user_id;
 elsif p_action='decline' or p_action='revoke' then
   delete from public.blk_shelf_cousins where reader_id=target.user_id and cousin_id=uid;
 else return jsonb_build_object('error','invalid'); end if;
 return public.blk_cousins_list();
end $$;

-- Public review names link only to public profiles. Private or unlisted
-- usernames, account ids, invite tokens, and email addresses never appear.
create or replace function public.blk_shelf_book_reviews(p_book_id text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_result jsonb;
begin
  if p_book_id is null or char_length(btrim(p_book_id)) not between 1 and 160 then raise exception 'Choose a valid book.'; end if;
  select jsonb_build_object(
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'rating',r.rating,'review',r.review,'displayName',coalesce(nullif(p.display_name,''),'Reader'),'updatedAt',r.updated_at,'profileHandle',s.handle) order by r.updated_at desc,r.id)
      from (select * from public.blk_shelf_reader_reviews where book_id = btrim(p_book_id) order by updated_at desc,id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000))) r
      left join public.blk_shelf_reader_profiles p on p.user_id = r.user_id left join public.blk_shelf_spaces s on s.user_id=r.user_id and s.visibility='public'), '[]'::jsonb),
    'count', (select count(*) from public.blk_shelf_reader_reviews where book_id = btrim(p_book_id)),
    'average', coalesce((select avg(rating) from public.blk_shelf_reader_reviews where book_id = btrim(p_book_id)),0),
    'mine', (select jsonb_build_object('id',r.id,'rating',r.rating,'review',r.review,'displayName',coalesce(nullif(p.display_name,''),'Reader'),'updatedAt',r.updated_at,'profileHandle',s.handle)
      from public.blk_shelf_reader_reviews r left join public.blk_shelf_reader_profiles p on p.user_id = r.user_id left join public.blk_shelf_spaces s on s.user_id=r.user_id and s.visibility='public'
      where r.user_id = v_user and r.book_id = btrim(p_book_id)),
    'displayName', coalesce((select nullif(display_name,'') from public.blk_shelf_reader_profiles where user_id = v_user),'Reader')
  ) into v_result;
  return v_result;
end $$;

-- A public profile becoming private must not automatically authorize all old
-- instant public cousins. Existing connections become requests for approval.
create or replace function public.blk_space_privacy_cousins()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.visibility<>'private' and new.visibility='private' then
   update public.blk_shelf_cousins set accepted=false where cousin_id=new.user_id;
 elsif old.visibility<>'public' and new.visibility='public' then
   update public.blk_shelf_cousins set accepted=true where cousin_id=new.user_id;
 end if;
 return new;
end $$;
drop trigger if exists blk_space_privacy_cousins on public.blk_shelf_spaces;
create trigger blk_space_privacy_cousins after update of visibility on public.blk_shelf_spaces for each row execute function public.blk_space_privacy_cousins();

revoke all on function public.blk_space_search(text),public.blk_cousins_list(),public.blk_cousins_change(text,text),public.blk_space_shared(text,uuid),public.blk_shelf_book_reviews(text,integer) from public,anon,authenticated;
grant execute on function public.blk_space_search(text),public.blk_space_shared(text,uuid),public.blk_shelf_book_reviews(text,integer) to anon,authenticated;
grant execute on function public.blk_cousins_list(),public.blk_cousins_change(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
