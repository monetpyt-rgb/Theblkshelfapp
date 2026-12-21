-- Daily care is independent of evolution. Additive migration: keep all existing pets and goals.
begin;
-- Respect the visible stage of existing companions on the first migration only,
-- without inventing historical feeding records or waking new pets on a rerun.
do $$ begin
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='blk_shelf_shelflings' and column_name='awakened_at') then
  alter table public.blk_shelf_shelflings add column awakened_at timestamptz;
  update public.blk_shelf_shelflings set awakened_at=created_at where progress>=25;
 end if;
end $$;

create table if not exists public.blk_reader_reading_checkins (
 user_id uuid not null references auth.users(id) on delete cascade,
 reading_day date not null, checked_at timestamptz not null default now(),
 primary key(user_id,reading_day)
);
create table if not exists public.blk_shelfling_feed_days (
 user_id uuid not null, author_id text not null, goal_kind text not null, goal_period text not null,
 feed_day date not null, fed_at timestamptz not null default now(),
 primary key(user_id,author_id,goal_kind,goal_period,feed_day),
 foreign key(user_id,author_id,goal_kind,goal_period)
 references public.blk_shelf_shelflings(user_id,author_id,goal_kind,goal_period) on delete cascade
);
alter table public.blk_reader_reading_checkins enable row level security;
alter table public.blk_shelfling_feed_days enable row level security;
revoke all on public.blk_reader_reading_checkins,public.blk_shelfling_feed_days from public,anon,authenticated;

-- These functions are private helpers, not directly callable by readers.
create or replace function public.blk_shelfling_evolution_goal(p_author text,p_kind text)
returns boolean language sql immutable set search_path='' as $$
 select case when coalesce(p_author,'')='' then p_kind in ('monthly-books','yearly-books')
 else p_kind in ('annual-words','annual-manuscripts','annual-publications','draft-words') end
$$;

create or replace function public.blk_shelfling_care_status(p_author text,p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); target integer; total bigint; complete boolean;
begin
 if auth.uid() is null or p_day is null or p_day not between current_date-1 and current_date+1 then raise exception 'Sign in and use the current date'; end if;
 if aid='' then
  complete:=exists(select 1 from public.blk_reader_reading_checkins where user_id=auth.uid() and reading_day=p_day);
  return jsonb_build_object('day',p_day,'complete',complete,'target',1,'value',case when complete then 1 else 0 end);
 end if;
 perform public.blk_author_require_profile(aid);
 target:=coalesce((select daily_word_goal from public.blk_author_writing_settings where author_id=aid),0);
 total:=coalesce((select sum(words) from public.blk_author_writing_log where author_id=aid and writing_day=p_day),0);
 return jsonb_build_object('day',p_day,'complete',target>0 and total>=target,'target',target,'value',total);
end $$;

create or replace function public.blk_shelfling_award_care(p_author text,p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); care jsonb:=public.blk_shelfling_care_status(aid,p_day);
begin
 if (care->>'complete')::boolean then
  -- Each qualifying local day awards one meal to every owned companion,
  -- including fully evolved and legacy companions. Retries are idempotent.
  insert into public.blk_shelfling_feed_days(user_id,author_id,goal_kind,goal_period,feed_day)
  select user_id,author_id,goal_kind,goal_period,p_day from public.blk_shelf_shelflings
  where user_id=auth.uid() and author_id=aid
  on conflict do nothing;
  update public.blk_shelf_shelflings set awakened_at=now()
  where user_id=auth.uid() and author_id=aid and awakened_at is null;
 end if;
 return care;
end $$;

create or replace function public.blk_shelfling_dashboard(p_author text,p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); options jsonb; care jsonb;
begin
 -- Authentication and pen-name ownership checked here and in the goal helper.
 care:=public.blk_shelfling_award_care(aid,p_day);
 -- Only book/long-term writing goals evolve a companion. Retain the
 -- high-water mark and all previously earned stages, even for retired goals.
 update public.blk_shelf_shelflings s set
 progress=greatest(s.progress,least(100,floor(100::numeric*o.current_value/o.target)::integer)),
 completed_at=case when o.current_value>=o.target then coalesce(s.completed_at,now()) else s.completed_at end
 from public.blk_shelfling_options(aid,p_day) o
 where s.user_id=auth.uid() and s.author_id=aid and s.goal_kind=o.kind and s.goal_period=o.period
 and public.blk_shelfling_evolution_goal(aid,o.kind)
 and (s.progress<least(100,floor(100::numeric*o.current_value/o.target)::integer) or (s.completed_at is null and o.current_value>=o.target));
 select coalesce(jsonb_agg(to_jsonb(o) order by o.kind,o.label),'[]'::jsonb) into options
 from public.blk_shelfling_options(aid,p_day) o where public.blk_shelfling_evolution_goal(aid,o.kind);
 return jsonb_build_object('options',options,'care',care,'pets',coalesce((
 select jsonb_agg((to_jsonb(s)-'user_id'-'author_id') || jsonb_build_object(
   'last_fed_on',(select max(f.feed_day) from public.blk_shelfling_feed_days f where (f.user_id,f.author_id,f.goal_kind,f.goal_period)=(s.user_id,s.author_id,s.goal_kind,s.goal_period)),
   'fed_today',exists(select 1 from public.blk_shelfling_feed_days f where (f.user_id,f.author_id,f.goal_kind,f.goal_period)=(s.user_id,s.author_id,s.goal_kind,s.goal_period) and f.feed_day=p_day),
   'feed_count',(select count(*) from public.blk_shelfling_feed_days f where (f.user_id,f.author_id,f.goal_kind,f.goal_period)=(s.user_id,s.author_id,s.goal_kind,s.goal_period)),
   'legacy_goal',not public.blk_shelfling_evolution_goal(aid,s.goal_kind))
   order by s.created_at desc)
 from public.blk_shelf_shelflings s where s.user_id=auth.uid() and s.author_id=aid),'[]'::jsonb));
end $$;

create or replace function public.blk_shelfling_adopt(p_author text,p_day date,p_kind text,p_period text,p_species text,p_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid text:=coalesce(p_author,''); chosen record;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if aid<>'' then perform public.blk_author_require_profile(aid); end if;
 if not public.blk_shelfling_evolution_goal(aid,p_kind) then raise exception 'Choose a monthly or annual book goal, or a long-term writing goal'; end if;
 select * into chosen from public.blk_shelfling_options(aid,p_day) o where o.kind=p_kind and o.period=p_period;
 if not found then raise exception 'Set a goal before adopting a Shelfling'; end if;
 insert into public.blk_shelf_shelflings(user_id,author_id,goal_kind,goal_period,species,name,goal_label)
 values(auth.uid(),aid,p_kind,p_period,p_species,trim(p_name),chosen.label)
 on conflict(user_id,author_id,goal_kind,goal_period) do nothing;
 return public.blk_shelfling_dashboard(aid,p_day);
end $$;

create or replace function public.blk_reader_reading_checkin(p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_day is null or p_day not between current_date-1 and current_date+1 then raise exception 'Sign in and use the current date'; end if;
 insert into public.blk_reader_reading_checkins(user_id,reading_day) values(auth.uid(),p_day) on conflict do nothing;
 return public.blk_shelfling_dashboard('',p_day);
end $$;

-- Award author care as soon as the persisted writing log reaches the daily goal,
-- not only when the owner opens the Shelflings panel. Corrections never take away a meal.
create or replace function public.blk_shelfling_after_writing_log()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and new.writing_day between current_date-1 and current_date+1 then
  perform public.blk_shelfling_award_care(new.author_id,new.writing_day);
 end if;
 return new;
end $$;
drop trigger if exists blk_shelfling_after_writing_log on public.blk_author_writing_log;
create trigger blk_shelfling_after_writing_log after insert or update of words on public.blk_author_writing_log
for each row execute function public.blk_shelfling_after_writing_log();

revoke all on function public.blk_shelfling_evolution_goal(text,text),public.blk_shelfling_care_status(text,date),public.blk_shelfling_award_care(text,date),public.blk_shelfling_after_writing_log(),public.blk_reader_reading_checkin(date),public.blk_shelfling_dashboard(text,date),public.blk_shelfling_adopt(text,date,text,text,text,text) from public,anon,authenticated;
grant execute on function public.blk_reader_reading_checkin(date),public.blk_shelfling_dashboard(text,date),public.blk_shelfling_adopt(text,date,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
