-- Additive notification inbox. Clearing alerts never changes the underlying
-- Krew relationships, subscriptions, submissions, Shelflings or reading list.
begin;
create table if not exists public.blk_notification_inbox_state (
 user_id uuid not null references auth.users(id) on delete cascade,
 notice_key text not null check(length(notice_key) between 1 and 100),
 read_at timestamptz not null default now(),
 dismissed_at timestamptz,
 primary key(user_id,notice_key)
);
alter table public.blk_notification_inbox_state enable row level security;
revoke all on public.blk_notification_inbox_state from public,anon,authenticated;

-- Use the existing privacy-filtered Draft Shelf RPC. All other sources are
-- scoped to the caller. Opaque keys contain no raw account IDs.
create or replace function public.blk_notification_inbox(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or p_day is null or p_day not between current_date-1 and current_date+1 then
   raise exception 'Sign in and use the current date';
 end if;
 with sources as (
  select 'draft:'||(n->>'id') as id, 'draft' as category,
   coalesce(n->>'author','Author')||' · '||coalesce(n->>'title','Project') as title,
   case n->>'kind' when 'milestone' then 'Reached '||(n->>'milestone')||'%'
    when 'cover' then 'Cover reveal' when 'reveal' then 'Secret project revealed!'
    when 'release' then 'Release announcement'||coalesce(': '||(n->>'release_date'),'')
    when 'publication' then 'Now published!' else 'Project update' end as message,
   (n->>'created_at')::timestamptz as created_at,
   n->>'author_id' as target, n->>'author' as target_name,
   (n->>'read_at')::timestamptz as source_read
  from jsonb_array_elements(public.blk_author_notices()) n
  union all
  select 'krew:'||md5(concat_ws('|',c.reader_id,c.cousin_id,extract(epoch from c.created_at)::text,c.accepted::text)),
   'krew',case when c.accepted then 'You’ve got new Krew!' else 'Krew request' end,
   '@'||s.handle||case when c.accepted then ' added you as Krew.' else ' requested to join your Krew.' end,
   c.created_at,null,null,null
  from public.blk_shelf_cousins c join public.blk_shelf_spaces s on s.user_id=c.reader_id
  where c.cousin_id=auth.uid() and s.visibility<>'link'
  union all
  select 'krew-approved:'||md5(concat_ws('|',c.reader_id,c.cousin_id,extract(epoch from c.created_at)::text)),
   'krew','Krew request accepted','@'||s.handle||' accepted your Krew request.',
   c.created_at,s.handle,null,null
  from public.blk_shelf_cousins c join public.blk_shelf_spaces s on s.user_id=c.cousin_id
  where c.reader_id=auth.uid() and c.accepted and s.visibility='private'
  union all
  select 'feeding:'||p_day::text,'feeding','Time to care for your Shelfling!',
   'Complete today’s reading check-in or writing goal to feed your companion.',
   p_day::timestamptz,null,null,null
  where public.blk_shelfling_due(auth.uid(),p_day)
  union all
  select 'release:'||md5(b."Book_ID"::text),'release',coalesce(b."Title",'Upcoming book'),
   'Upcoming from '||coalesce(b."Author_Name",'your favorite author')||' · '||left(b."Release/Expected_Release_Date"::text,10),
   f.created_at,b."Book_ID"::text,null,null
  from public.public_library_books b join public.blk_shelf_reader_favorite_authors f
    on f.author_id=b."Author_ID"::text and f.user_id=auth.uid()
  where left(b."Release/Expected_Release_Date"::text,10) ~ '^\d{4}-\d{2}-\d{2}$'
    and left(b."Release/Expected_Release_Date"::text,10)>=p_day::text
    and not exists(select 1 from public.blk_shelf_reader_shelves r where r.user_id=auth.uid() and r.book_id=b."Book_ID"::text)
    and not exists(select 1 from public.blk_shelf_reader_dismissed_releases r where r.user_id=auth.uid() and r.book_id=b."Book_ID"::text)
  union all
  select 'submission:'||md5(concat_ws('|',s.kind,s.id,s.status)), 'submission',
   coalesce(nullif(s.title,''),s.kind), s.kind||' · '||coalesce(s.status,'Pending'),
   s.created_at,null,null,null
  from (
   select 'New book'::text as kind,submission_id::text as id,author_id,title,submission_status::text as status,created_at from public.book_submissions
   union all select 'Book update',request_id::text,author_id,proposed_data->>'title',request_status::text,created_at from public.book_update_requests
   union all select 'Author profile',request_id::text,author_id,author_name,request_status::text,created_at from public.author_update_requests
  ) s
  where exists(select 1 from public.blk_author_accounts a join public.authors au on au."AUTHOR_ID"=a.author_id
    where a.user_id=auth.uid() and a.author_id=s.author_id and lower(au."APPROVAL")='approved')
 ), visible as (
  select distinct on(s.id) s.*,coalesce(st.read_at,s.source_read) as read_at
  from sources s left join public.blk_notification_inbox_state st on st.user_id=auth.uid() and st.notice_key=s.id
  where st.dismissed_at is null order by s.id,s.created_at desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'title',title,'message',message,
  'created_at',created_at,'target',target,'target_name',target_name,'read_at',read_at) order by created_at desc,id),'[]'::jsonb)
 into result from visible;
 return result;
end $$;

-- Only mutate the caller's own currently visible inbox entries. A snapshot of
-- IDs means Clear all cannot swallow a notification arriving during the click.
create or replace function public.blk_notification_update(p_day date,p_ids text[],p_dismiss boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_ids is null or cardinality(p_ids)>1000 or p_dismiss is null then raise exception 'Invalid notification request'; end if;
 insert into public.blk_notification_inbox_state as st(user_id,notice_key,read_at,dismissed_at)
 select auth.uid(),n->>'id',now(),case when p_dismiss then now() end
 from jsonb_array_elements(public.blk_notification_inbox(p_day)) n
 where n->>'id'=any(p_ids)
 on conflict(user_id,notice_key) do update set read_at=coalesce(st.read_at,excluded.read_at),dismissed_at=coalesce(st.dismissed_at,excluded.dismissed_at);
end $$;
revoke all on function public.blk_notification_inbox(date),public.blk_notification_update(date,text[],boolean) from public,anon,authenticated;
grant execute on function public.blk_notification_inbox(date),public.blk_notification_update(date,text[],boolean) to authenticated;
notify pgrst,'reload schema';
commit;
