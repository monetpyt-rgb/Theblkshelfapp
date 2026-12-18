-- Profile-level counts only; existing connections and visibility rules stay intact.
begin;
create or replace function public.blk_kin_stats(p_handle text default null,p_token uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'kin',(select count(*) from public.blk_shelf_cousins c join public.blk_shelf_spaces k on k.user_id=c.cousin_id where c.reader_id=s.user_id and c.accepted and k.visibility<>'link'),
    'books',(select count(*) from public.blk_shelf_reader_shelves b where b.user_id=s.user_id),
    'reviews',(select count(*) from public.blk_shelf_reader_reviews r where r.user_id=s.user_id),
    'mutual',case when auth.uid() is not null and auth.uid()<>s.user_id and p_token is null then
      (select count(*) from public.blk_shelf_cousins a join public.blk_shelf_cousins b on a.cousin_id=b.cousin_id join public.blk_shelf_spaces k on k.user_id=a.cousin_id
       where a.reader_id=auth.uid() and b.reader_id=s.user_id and a.accepted and b.accepted and k.visibility<>'link') else null end)
  from public.blk_shelf_spaces s where
   (p_handle is null and p_token is null and s.user_id=auth.uid())
   or (p_handle is not null and p_token is null and s.handle=p_handle and
       (s.visibility='public' or (s.visibility='private' and (s.user_id=auth.uid() or exists(
        select 1 from public.blk_shelf_cousins c where c.reader_id=auth.uid() and c.cousin_id=s.user_id and c.accepted)))))
   or (p_handle is null and p_token is not null and s.visibility='link' and s.token=p_token)
  limit 1;
$$;
revoke all on function public.blk_kin_stats(text,uuid) from public,anon,authenticated;
grant execute on function public.blk_kin_stats(text,uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
