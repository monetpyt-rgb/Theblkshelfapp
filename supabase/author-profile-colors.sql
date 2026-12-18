-- Per-author appearance, independent of the reader profile and other pen names.
-- Apply after author-multiple-profiles.sql.
begin;
create table if not exists public.blk_author_appearance (
 author_id text primary key,
 theme text not null default 'Espresso' check (theme in ('Espresso','Rosewood','Midnight','Emerald','Lavender','Blush','Hot Pink','Cherry','Plum','Royal Blue','Teal','Sage','Terracotta','Butter Yellow','Onyx')),
 updated_at timestamptz not null default now()
);
alter table public.blk_author_appearance enable row level security;
revoke all on public.blk_author_appearance from public, anon, authenticated;
create or replace function public.blk_author_get_theme(p_author text) returns text language sql stable security definer set search_path='' as $$
 select coalesce(t.theme,'Espresso') from public.authors a left join public.blk_author_appearance t on t.author_id=a."AUTHOR_ID"
 where a."AUTHOR_ID"=p_author and lower(a."APPROVAL")='approved' limit 1
$$;
create or replace function public.blk_author_save_theme(p_author text,p_theme text) returns text language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 if p_theme is null or not (p_theme in ('Espresso','Rosewood','Midnight','Emerald','Lavender','Blush','Hot Pink','Cherry','Plum','Royal Blue','Teal','Sage','Terracotta','Butter Yellow','Onyx')) then
  raise exception 'Choose an available profile color';
 end if;
 insert into public.blk_author_appearance(author_id,theme,updated_at) values(aid,p_theme,now())
 on conflict(author_id) do update set theme=excluded.theme,updated_at=now();
 return p_theme;
end $$;
revoke all on function public.blk_author_get_theme(text),public.blk_author_save_theme(text,text) from public,anon,authenticated;
grant execute on function public.blk_author_get_theme(text) to anon,authenticated;
grant execute on function public.blk_author_save_theme(text,text) to authenticated;
commit;
notify pgrst, 'reload schema';
