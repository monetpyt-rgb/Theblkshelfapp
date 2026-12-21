-- Adds spoiler support without altering existing reviews or moderation data.
-- reader_review_reports, report_reader_review, reader_report_queue and
-- resolve_reader_reports are the existing Mate Masie moderation workflow.
begin;
alter table public.blk_shelf_reader_reviews add column if not exists contains_spoilers boolean not null default false;

create or replace function public.blk_shelf_set_review_with_spoiler(p_book_id text,p_rating integer,p_review text,p_contains_spoilers boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Reuse the existing catalog validation, review constraints and owner-only upsert.
  perform public.blk_shelf_set_review(p_book_id,p_rating,p_review);
  update public.blk_shelf_reader_reviews
    set contains_spoilers = case when btrim(coalesce(p_review,''))='' then false else coalesce(p_contains_spoilers,contains_spoilers) end
    where user_id=auth.uid() and book_id=btrim(p_book_id);
end $$;
revoke all on function public.blk_shelf_set_review_with_spoiler(text,integer,text,boolean) from public,anon,authenticated;
grant execute on function public.blk_shelf_set_review_with_spoiler(text,integer,text,boolean) to authenticated;

create or replace function public.blk_shelf_book_reviews(p_book_id text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_result jsonb;
begin
  if p_book_id is null or char_length(btrim(p_book_id)) not between 1 and 160 then raise exception 'Choose a valid book.'; end if;
  select jsonb_build_object(
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'rating',r.rating,'review',r.review,'containsSpoilers',r.contains_spoilers,'displayName',coalesce(nullif(p.display_name,''),'Reader'),'updatedAt',r.updated_at,'profileHandle',s.handle) order by r.updated_at desc,r.id)
      from (select * from public.blk_shelf_reader_reviews where book_id = btrim(p_book_id) order by updated_at desc,id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000))) r
      left join public.blk_shelf_reader_profiles p on p.user_id = r.user_id left join public.blk_shelf_spaces s on s.user_id=r.user_id and s.visibility='public'), '[]'::jsonb),
    'count', (select count(*) from public.blk_shelf_reader_reviews where book_id = btrim(p_book_id)),
    'average', coalesce((select avg(rating) from public.blk_shelf_reader_reviews where book_id = btrim(p_book_id)),0),
    'reactions', (select jsonb_build_object(
      'couldHaveBeenBetter', count(*) filter (where rating between 1 and 3),
      'likedIt', count(*) filter (where rating=4),
      'loveIt', count(*) filter (where rating=5))
      from public.blk_shelf_reader_reviews where book_id=btrim(p_book_id)),
    'mine', (select jsonb_build_object('id',r.id,'rating',r.rating,'review',r.review,'containsSpoilers',r.contains_spoilers,'displayName',coalesce(nullif(p.display_name,''),'Reader'),'updatedAt',r.updated_at,'profileHandle',s.handle)
      from public.blk_shelf_reader_reviews r left join public.blk_shelf_reader_profiles p on p.user_id = r.user_id left join public.blk_shelf_spaces s on s.user_id=r.user_id and s.visibility='public'
      where r.user_id = v_user and r.book_id = btrim(p_book_id)),
    'displayName', coalesce((select nullif(display_name,'') from public.blk_shelf_reader_profiles where user_id = v_user),'Reader')
  ) into v_result;
  return v_result;
end $$;

create or replace function public.blk_shelf_get_profile(p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare v_user uuid := auth.uid(); v_result jsonb;
begin
  if v_user is null then raise exception 'Log in to see your profile.'; end if;
  select jsonb_build_object(
    'displayName', coalesce((select display_name from public.blk_shelf_reader_profiles where user_id = v_user), ''),
    'reviewCount', (select count(*) from public.blk_shelf_reader_reviews where user_id = v_user),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'bookId',r.book_id,'rating',r.rating,'review',r.review,'containsSpoilers',r.contains_spoilers,'updatedAt',r.updated_at) order by r.updated_at desc,r.id)
      from (select * from public.blk_shelf_reader_reviews where user_id = v_user order by updated_at desc,id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000))) r), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;


commit;
notify pgrst, 'reload schema';
