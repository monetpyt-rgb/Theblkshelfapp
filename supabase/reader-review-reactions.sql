-- Existing numeric review values and constraints are retained. Public totals use three reaction buckets.
begin;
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
    'reactions', (select jsonb_build_object(
      'couldHaveBeenBetter', count(*) filter (where rating between 1 and 3),
      'likedIt', count(*) filter (where rating=4),
      'loveIt', count(*) filter (where rating=5))
      from public.blk_shelf_reader_reviews where book_id=btrim(p_book_id)),
    'mine', (select jsonb_build_object('id',r.id,'rating',r.rating,'review',r.review,'displayName',coalesce(nullif(p.display_name,''),'Reader'),'updatedAt',r.updated_at,'profileHandle',s.handle)
      from public.blk_shelf_reader_reviews r left join public.blk_shelf_reader_profiles p on p.user_id = r.user_id left join public.blk_shelf_spaces s on s.user_id=r.user_id and s.visibility='public'
      where r.user_id = v_user and r.book_id = btrim(p_book_id)),
    'displayName', coalesce((select nullif(display_name,'') from public.blk_shelf_reader_profiles where user_id = v_user),'Reader')
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.blk_shelf_book_reviews(text,integer) from public,anon,authenticated;
grant execute on function public.blk_shelf_book_reviews(text,integer) to anon,authenticated;
commit;
notify pgrst, 'reload schema';
