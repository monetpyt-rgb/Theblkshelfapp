-- Adds dated daily-writing companions without altering existing data or access grants.
begin;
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
 union all select 'daily-words',p_day::text,'Daily writing · '||to_char(p_day,'Mon FMDD'),coalesce((select sum(l.words) from public.blk_author_writing_log l where l.author_id=aid and l.writing_day=p_day),0),s.daily_word_goal::bigint from public.blk_author_writing_settings s where s.author_id=aid and s.daily_word_goal>0
 union all select 'draft-words',w.id::text,w.title||' · word goal',w.word_count::bigint,w.word_goal::bigint from public.blk_author_wips w where w.author_id=aid and w.archived_at is null and w.published_at is null and w.word_goal>0;
 end if;
end $$;

revoke all on function public.blk_shelfling_options(text,date) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
