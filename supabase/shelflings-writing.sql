-- Additive Shelflings and writing log: private, verified author-scoped operations.
begin;
create table if not exists public.blk_author_writing_settings (
 author_id text primary key, daily_word_goal integer not null default 0 check(daily_word_goal between 0 and 1000000)
);
create table if not exists public.blk_author_writing_log (
 author_id text not null, wip_id uuid not null references public.blk_author_wips(id) on delete restrict,
 writing_day date not null, words integer not null check(words between 0 and 1000000),
 updated_at timestamptz not null default now(), primary key(author_id,wip_id,writing_day)
);
create table if not exists public.blk_shelf_shelflings (
 user_id uuid not null references auth.users(id) on delete cascade,
 author_id text not null default '', goal_kind text not null, goal_period text not null,
 species text not null check(species in ('elephant','panther','leopard','zebra','dragon','griffin','phoenix','unicorn','cat','plant','dog','bunny','bike','car','yorkie','pitbull','rottweiler','cane-corso')),
 name text not null check(length(trim(name)) between 1 and 40),
 goal_label text not null, progress integer not null default 0 check(progress between 0 and 100),
 created_at timestamptz not null default now(), completed_at timestamptz,
 primary key(user_id,author_id,goal_kind,goal_period)
);
alter table public.blk_author_writing_settings enable row level security;
alter table public.blk_author_writing_log enable row level security;
alter table public.blk_shelf_shelflings enable row level security;
-- No direct client access; only checked RPCs below. RLS also defaults to deny.
revoke all on public.blk_author_writing_settings,public.blk_author_writing_log,public.blk_shelf_shelflings from public,anon,authenticated;

create or replace function public.blk_author_writing_for(p_author text,p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 if p_day is null or p_day<date '2000-01-01' or p_day>current_date+1 then raise exception 'Choose a valid writing date'; end if;
 return jsonb_build_object(
  'daily_goal',coalesce((select daily_word_goal from public.blk_author_writing_settings where author_id=aid),0),
  'daily_words',coalesce((select sum(words) from public.blk_author_writing_log where author_id=aid and writing_day=p_day),0),
  'entries',coalesce((select jsonb_object_agg(wip_id::text,words) from public.blk_author_writing_log where author_id=aid and writing_day=p_day),'{}'::jsonb),
  'year_logged',coalesce((select sum(words) from public.blk_author_writing_log where author_id=aid and extract(year from writing_day)=extract(year from p_day)),0),
  'drafts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'word_count',word_count,'word_goal',word_goal) order by position,created_at) from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null),'[]'::jsonb));
end $$;

create or replace function public.blk_author_save_daily_goal(p_author text,p_goal integer)
returns void language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 if p_goal is null or p_goal not between 0 and 1000000 then raise exception 'Enter a whole number between 0 and 1,000,000'; end if;
 insert into public.blk_author_writing_settings(author_id,daily_word_goal) values(aid,p_goal)
 on conflict(author_id) do update set daily_word_goal=excluded.daily_word_goal;
end $$;

create or replace function public.blk_author_log_words(p_author text,p_wip uuid,p_day date,p_words integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); current_words integer; previous_words integer; next_words bigint;
begin
 if p_day is null or p_day<date '2000-01-01' or p_day>current_date+1 or p_words is null or p_words not between 0 and 1000000 then raise exception 'Choose a valid date and whole word count'; end if;
 perform pg_advisory_xact_lock(hashtext(aid));
 select word_count into current_words from public.blk_author_wips where id=p_wip and author_id=aid and archived_at is null and published_at is null for update;
 if not found then raise exception 'Your active draft was not found'; end if;
 select words into previous_words from public.blk_author_writing_log where author_id=aid and wip_id=p_wip and writing_day=p_day;
 next_words:=current_words::bigint+p_words-coalesce(previous_words,0);
 if next_words not between 0 and 2147483647 then raise exception 'This would make the draft word count invalid. Check its current word count first.'; end if;
 insert into public.blk_author_writing_log(author_id,wip_id,writing_day,words) values(aid,p_wip,p_day,p_words)
 on conflict(author_id,wip_id,writing_day) do update set words=excluded.words,updated_at=now();
 update public.blk_author_wips set word_count=next_words::integer,updated_at=now() where id=p_wip and author_id=aid;
 return public.blk_author_writing_for(aid,p_day);
end $$;

-- Only internal checked RPCs can enumerate goals. Both progress and target come from stored data, not client percentages.
create or replace function public.blk_shelfling_options(p_author text,p_day date)
returns table(kind text,period text,label text,current_value bigint,target bigint)
language plpgsql stable security definer set search_path='' as $$
declare aid text; y integer:=extract(year from p_day); month_start date:=date_trunc('month',p_day)::date; year_start date:=date_trunc('year',p_day)::date; yr text:=to_char(p_day,'YYYY'); mo text:=to_char(p_day,'YYYY-MM');
begin
 if auth.uid() is null or p_day is null or p_day not between current_date-1 and current_date+1 then raise exception 'Sign in and use the current date'; end if;
 if coalesce(p_author,'')='' then
 return query
 with g as (select * from public.blk_shelf_reading_goals where user_id=auth.uid()),
 finished as (select book_id,completed_on from public.blk_shelf_reader_shelves where user_id=auth.uid() and status='Finished'),
 known as (select coalesce(nullif(trim(b."Author_ID"::text),''),lower(trim(b."Author_Name"::text))) as author_key,f.completed_on
 from finished f join lateral (select "Author_ID","Author_Name" from public.public_library_books where "Book_ID"::text=f.book_id limit 1) b on true
 where coalesce(trim(b."Author_Name"::text),'') not in ('','Independent Author')),
 first_reads as (select min(completed_on) first_day from known group by author_key having not bool_or(completed_on is null or completed_on>p_day))
 select 'monthly-books',mo,'Monthly books',(select count(*) from finished where completed_on between month_start and p_day),g.monthly_books::bigint from g where g.monthly_books>0
 union all select 'yearly-books',yr,'Annual books',(select count(*) from finished where completed_on between year_start and p_day),g.yearly_books::bigint from g where g.yearly_books>0
 union all select 'monthly-authors',mo,'Monthly new authors',(select count(*) from first_reads where first_day between month_start and p_day),g.monthly_authors::bigint from g where g.monthly_authors>0
 union all select 'yearly-authors',yr,'Annual new authors',(select count(*) from first_reads where first_day between year_start and p_day),g.yearly_authors::bigint from g where g.yearly_authors>0;
 else
 aid:=public.blk_author_require_profile(p_author);
 return query
 with g as (select * from public.blk_author_goals where author_id=aid and year=y)
 select 'annual-words',yr,'Annual writing',g.words_written::bigint+coalesce((select sum(words) from public.blk_author_writing_log where author_id=aid and writing_day between year_start and p_day),0),g.word_goal::bigint from g where g.word_goal>0
 union all select 'annual-manuscripts',yr,'Annual manuscripts',(select count(*) from public.blk_author_wips where author_id=aid and extract(year from completed_at)=y),g.manuscript_goal::bigint from g where g.manuscript_goal>0
 union all select 'annual-publications',yr,'Annual publications',(select count(distinct "Book_ID") from public.books where "Author_ID"=aid and lower("Is_Live")='yes' and left("Release/Expected_Release_Date"::text,4)=yr and "Release/Expected_Release_Date"::text<=p_day::text),g.publication_goal::bigint from g where g.publication_goal>0
 union all select 'draft-words',w.id::text,w.title||' · word goal',w.word_count::bigint,w.word_goal::bigint from public.blk_author_wips w where w.author_id=aid and w.archived_at is null and w.published_at is null and w.word_goal>0;
 end if;
end $$;

create or replace function public.blk_shelfling_dashboard(p_author text,p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); options jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if aid<>'' then perform public.blk_author_require_profile(aid); end if;
 -- High-water mark: a missed goal, changed target or later edit cannot make a pet regress.
 update public.blk_shelf_shelflings s set
 progress=greatest(s.progress,least(100,floor(100::numeric*o.current_value/o.target)::integer)),
 completed_at=case when o.current_value>=o.target then coalesce(s.completed_at,now()) else s.completed_at end
 from public.blk_shelfling_options(aid,p_day) o where s.user_id=auth.uid() and s.author_id=aid and s.goal_kind=o.kind and s.goal_period=o.period
 and (s.progress<least(100,floor(100::numeric*o.current_value/o.target)::integer) or (s.completed_at is null and o.current_value>=o.target));
 select coalesce(jsonb_agg(to_jsonb(o) order by o.kind,o.label),'[]'::jsonb) into options from public.blk_shelfling_options(aid,p_day) o;
 return jsonb_build_object('options',options,'pets',coalesce((select jsonb_agg(to_jsonb(s)-'user_id'-'author_id' order by created_at desc) from public.blk_shelf_shelflings s where s.user_id=auth.uid() and s.author_id=aid),'[]'::jsonb));
end $$;

create or replace function public.blk_shelfling_adopt(p_author text,p_day date,p_kind text,p_period text,p_species text,p_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); chosen record;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if aid<>'' then perform public.blk_author_require_profile(aid); end if;
 select * into chosen from public.blk_shelfling_options(aid,p_day) o where o.kind=p_kind and o.period=p_period;
 if not found then raise exception 'Set a goal before adopting a Shelfling'; end if;
 insert into public.blk_shelf_shelflings(user_id,author_id,goal_kind,goal_period,species,name,goal_label)
 values(auth.uid(),aid,p_kind,p_period,p_species,trim(p_name),chosen.label)
 on conflict(user_id,author_id,goal_kind,goal_period) do nothing;
 return public.blk_shelfling_dashboard(aid,p_day);
end $$;

revoke all on function public.blk_shelfling_options(text,date),public.blk_shelfling_dashboard(text,date),public.blk_shelfling_adopt(text,date,text,text,text,text), public.blk_author_writing_for(text,date),public.blk_author_save_daily_goal(text,integer),public.blk_author_log_words(text,uuid,date,integer) from public,anon,authenticated;
grant execute on function public.blk_shelfling_dashboard(text,date),public.blk_shelfling_adopt(text,date,text,text,text,text),public.blk_author_writing_for(text,date),public.blk_author_save_daily_goal(text,integer),public.blk_author_log_words(text,uuid,date,integer) to authenticated;
notify pgrst,'reload schema';
commit;
