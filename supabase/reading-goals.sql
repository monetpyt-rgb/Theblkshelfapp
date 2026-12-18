-- The BLK Shelf: additive reading goals and completion dates.
-- Existing read dates remain NULL; updated_at may represent a favorite change.
-- Apply once to the existing Supabase project, before releasing the goal feature.
begin;
alter table public.blk_shelf_reader_shelves add column if not exists completed_on date;
create table if not exists public.blk_shelf_reading_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  monthly_books integer not null default 0 check (monthly_books between 0 and 1000),
  yearly_books integer not null default 0 check (yearly_books between 0 and 10000),
  monthly_authors integer not null default 0 check (monthly_authors between 0 and 1000),
  yearly_authors integer not null default 0 check (yearly_authors between 0 and 10000),
  shared boolean not null default false
);
alter table public.blk_shelf_reading_goals enable row level security;
drop policy if exists reader_owns_goals on public.blk_shelf_reading_goals;
create policy reader_owns_goals on public.blk_shelf_reading_goals for all to authenticated
  using (auth.uid()=user_id) with check (auth.uid()=user_id);
revoke all on public.blk_shelf_reading_goals from public,anon,authenticated;
grant select,insert,update on public.blk_shelf_reading_goals to authenticated;

-- Only an actual status transition records a finish; favorites and other updates
-- cannot change the date. An owner may correct or clear a date in My Shelf.
create or replace function public.blk_shelf_record_finished()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if TG_OP='INSERT' then
    if new.status='Finished' and new.completed_on is null then new.completed_on=current_date; end if;
  elsif new.status is distinct from old.status then
    new.completed_on=case when new.status='Finished' then current_date else null end;
  end if;
  return new;
end;
$$;
drop trigger if exists blk_shelf_record_finished on public.blk_shelf_reader_shelves;
create trigger blk_shelf_record_finished before insert or update of status
  on public.blk_shelf_reader_shelves for each row execute function public.blk_shelf_record_finished();

-- The public endpoint requires both an accessible profile and an explicit goal
-- sharing preference. The function returns aggregates, not finished book IDs,
-- dates, user IDs or private reader data.
create or replace function public.blk_shelf_shared_reading_goals(p_handle text,p_token uuid)
returns jsonb language sql stable security definer set search_path='' as $$
with owner as (
  select s.user_id,g.monthly_books,g.yearly_books,g.monthly_authors,g.yearly_authors
  from public.blk_shelf_spaces s join public.blk_shelf_reading_goals g on g.user_id=s.user_id
  where g.shared and ((s.visibility='public' and s.handle=p_handle and p_token is null)
      or (s.visibility='link' and s.token=p_token and p_handle is null))
  limit 1
), finished as (
  select s.book_id,s.completed_on from public.blk_shelf_reader_shelves s join owner o on o.user_id=s.user_id
  where s.status='Finished'
), read_authors as (
  select f.book_id,f.completed_on,
    coalesce(nullif(trim(b.author_id),''),lower(trim(b.author_name))) as author_key,
    trim(b.author_name) as author_name
  from finished f join lateral (
    select "Author_ID"::text as author_id,"Author_Name"::text as author_name
    from public.public_library_books where "Book_ID"::text=f.book_id limit 1
  ) b on true
  where coalesce(trim(b.author_name),'') not in ('','Independent Author')
), authors as (
  select author_key,min(author_name) as name,count(*) as total,min(completed_on) as first_date,
    bool_or(completed_on is null or completed_on>current_date) as unknown_date
  from read_authors group by author_key
), top_authors as (
  select name,total from authors order by total desc,name limit 5
)
select jsonb_build_object(
  'goals',jsonb_build_object('monthlyBooks',o.monthly_books,'yearlyBooks',o.yearly_books,
    'monthlyAuthors',o.monthly_authors,'yearlyAuthors',o.yearly_authors,'shared',true),
  'monthlyBooks',(select count(*) from finished where completed_on between date_trunc('month',current_date)::date and current_date),
  'yearlyBooks',(select count(*) from finished where completed_on between date_trunc('year',current_date)::date and current_date),
  'monthlyAuthors',(select count(*) from authors where not unknown_date and first_date between date_trunc('month',current_date)::date and current_date),
  'yearlyAuthors',(select count(*) from authors where not unknown_date and first_date between date_trunc('year',current_date)::date and current_date),
  'topAuthors',coalesce((select jsonb_agg(jsonb_build_object('name',name,'count',total) order by total desc,name) from top_authors),'[]'::jsonb)
) from owner o;
$$;
revoke all on function public.blk_shelf_shared_reading_goals(text,uuid) from public,anon,authenticated;
grant execute on function public.blk_shelf_shared_reading_goals(text,uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
