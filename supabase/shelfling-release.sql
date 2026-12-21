-- Install an owner-only release RPC. The migration itself does not release
-- any companion. Only an authenticated owner's later action can remove one.
begin;
create or replace function public.blk_shelfling_release(
 p_author text,p_kind text,p_period text,p_created_at timestamptz
) returns boolean
language plpgsql security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); removed integer;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if aid<>'' then perform public.blk_author_require_profile(aid); end if;
 if p_kind is null or p_period is null or p_created_at is null then raise exception 'Choose a Shelfling'; end if;
 -- The original adoption timestamp prevents a stale screen from removing a
 -- replacement adopted for the same goal. Only the exact owned pet is affected.
 -- Its private feeding history follows the existing FK cascade; check-ins,
 -- words, book status, annual/draft goals and other companions are untouched.
 delete from public.blk_shelf_shelflings
 where user_id=auth.uid() and author_id=aid and goal_kind=p_kind
 and goal_period=p_period and created_at=p_created_at;
 get diagnostics removed=row_count;
 return removed=1;
end $$;
revoke all on function public.blk_shelfling_release(text,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.blk_shelfling_release(text,text,text,timestamptz) to authenticated;
notify pgrst,'reload schema';
commit;
