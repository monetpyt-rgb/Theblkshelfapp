-- Private rest dates and opt-in feeding reminders. Existing goals and companions are untouched.
begin;
create table if not exists public.blk_author_rest_days (
 author_id text not null, rest_day date not null, is_rest boolean not null default true,
 updated_at timestamptz not null default now(), primary key(author_id,rest_day)
);
create table if not exists public.blk_shelfling_reminder_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false, timezone text not null default 'UTC',
 remind_at time not null default '19:00', updated_at timestamptz not null default now()
);
create table if not exists public.blk_shelfling_reminder_jobs (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 device_id uuid not null references public.blk_draft_push_devices(id) on delete cascade,
 reminder_day date not null, status text not null default 'pending' check(status in ('pending','sending','sent','skipped','failed')),
 attempts int not null default 0, created_at timestamptz not null default now(), next_attempt_at timestamptz not null default now(),
 claimed_at timestamptz, completed_at timestamptz, unique(device_id,reminder_day)
);
create index if not exists blk_shelfling_reminder_queue on public.blk_shelfling_reminder_jobs(status,next_attempt_at);
alter table public.blk_author_rest_days enable row level security;
alter table public.blk_shelfling_reminder_preferences enable row level security;
alter table public.blk_shelfling_reminder_jobs enable row level security;
revoke all on public.blk_author_rest_days,public.blk_shelfling_reminder_preferences,public.blk_shelfling_reminder_jobs from public,anon,authenticated;

create or replace function public.blk_author_is_rest_day(p_author text,p_day date)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.blk_author_rest_days where author_id=p_author and rest_day=p_day and is_rest)
$$;
create or replace function public.blk_author_set_rest_day(p_author text,p_day date,p_rest boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 if p_day is null or p_day<date '2000-01-01' or p_day>current_date+1 or p_rest is null then raise exception 'Choose a valid writing date'; end if;
 insert into public.blk_author_rest_days(author_id,rest_day,is_rest) values(aid,p_day,p_rest)
 on conflict(author_id,rest_day) do update set is_rest=excluded.is_rest,updated_at=now();
 return p_rest;
end $$;

-- Return the existing writing data with an additional rest flag; retain all log/goal behavior.
create or replace function public.blk_author_writing_for(p_author text,p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 if p_day is null or p_day<date '2000-01-01' or p_day>current_date+1 then raise exception 'Choose a valid writing date'; end if;
 return jsonb_build_object(
  'rest_day',public.blk_author_is_rest_day(aid,p_day),
  'daily_goal',coalesce((select daily_word_goal from public.blk_author_writing_settings where author_id=aid),0),
  'daily_words',coalesce((select sum(words) from public.blk_author_writing_log where author_id=aid and writing_day=p_day),0),
  'entries',coalesce((select jsonb_object_agg(wip_id::text,words) from public.blk_author_writing_log where author_id=aid and writing_day=p_day),'{}'::jsonb),
  'year_logged',coalesce((select sum(words) from public.blk_author_writing_log where author_id=aid and extract(year from writing_day)=extract(year from p_day)),0),
  'drafts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'word_count',word_count,'word_goal',word_goal) order by position,created_at) from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null),'[]'::jsonb));
end $$;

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
 return jsonb_build_object('day',p_day,'complete',target>0 and total>=target,'target',target,'value',total,'rest_day',public.blk_author_is_rest_day(aid,p_day));
end $$;

-- Only owners with an actually eligible, unfed companion are due. A rest day
-- suppresses author reminders; an optional real writing session can still earn care.
create or replace function public.blk_shelfling_due(p_user uuid,p_day date)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.blk_shelf_shelflings s
  where s.user_id=p_user
  and not exists(select 1 from public.blk_shelfling_feed_days f where (f.user_id,f.author_id,f.goal_kind,f.goal_period,f.feed_day)=(s.user_id,s.author_id,s.goal_kind,s.goal_period,p_day))
  and ((s.author_id='' and not exists(select 1 from public.blk_reader_reading_checkins c where c.user_id=p_user and c.reading_day=p_day))
   or (s.author_id<>'' and exists(select 1 from public.blk_author_accounts a join public.authors au on au."AUTHOR_ID"=a.author_id and lower(au."APPROVAL")='approved' where a.user_id=p_user and a.author_id=s.author_id)
    and not public.blk_author_is_rest_day(s.author_id,p_day)
    and exists(select 1 from public.blk_author_writing_settings w where w.author_id=s.author_id and w.daily_word_goal>0
     and w.daily_word_goal>coalesce((select sum(l.words) from public.blk_author_writing_log l where l.author_id=s.author_id and l.writing_day=p_day),0))))
 )
$$;
create or replace function public.blk_shelfling_reminder_status(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare owned boolean;
begin
 if auth.uid() is null or p_day is null or p_day not between current_date-1 and current_date+1 then raise exception 'Sign in and use the current date'; end if;
 select exists(select 1 from public.blk_shelf_shelflings s where s.user_id=auth.uid() and (s.author_id='' or exists(select 1 from public.blk_author_accounts a join public.authors au on au."AUTHOR_ID"=a.author_id and lower(au."APPROVAL")='approved' where a.user_id=auth.uid() and a.author_id=s.author_id))) into owned;
 return jsonb_build_object('owned',owned,'due',owned and public.blk_shelfling_due(auth.uid(),p_day),
 'enabled',coalesce((select enabled from public.blk_shelfling_reminder_preferences where user_id=auth.uid()),false),
 'timezone',(select timezone from public.blk_shelfling_reminder_preferences where user_id=auth.uid()),
 'time',coalesce((select to_char(remind_at,'HH24:MI') from public.blk_shelfling_reminder_preferences where user_id=auth.uid()),'19:00'));
end $$;
create or replace function public.blk_shelfling_set_reminder(p_enabled boolean,p_timezone text,p_time text,p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_status jsonb:=public.blk_shelfling_reminder_status(p_day);
begin
 if p_enabled is null or (p_enabled and not (current_status->>'owned')::boolean) then raise exception 'Adopt a Shelfling first'; end if;
 if p_timezone is null or length(p_timezone)>100 or not exists(select 1 from pg_timezone_names where name=p_timezone) or p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Choose a valid reminder time'; end if;
 insert into public.blk_shelfling_reminder_preferences(user_id,enabled,timezone,remind_at) values(auth.uid(),p_enabled,p_timezone,p_time::time)
 on conflict(user_id) do update set enabled=excluded.enabled,timezone=excluded.timezone,remind_at=excluded.remind_at,updated_at=now();
 return public.blk_shelfling_reminder_status(p_day);
end $$;
-- Only server-side scheduler can enqueue. Re-check ownership, consent, time,
-- rest and care again immediately before delivery. One reminder per device/day.
create or replace function public.blk_shelfling_enqueue_reminders()
returns void language sql security definer set search_path='' as $$
 insert into public.blk_shelfling_reminder_jobs(user_id,device_id,reminder_day)
 select p.user_id,d.id,local.t::date
 from public.blk_shelfling_reminder_preferences p join public.blk_draft_push_devices d on d.user_id=p.user_id
 cross join lateral (select now() at time zone p.timezone as t) local
 where p.enabled and local.t::time>=p.remind_at
 and public.blk_shelfling_due(p.user_id,local.t::date)
 on conflict(device_id,reminder_day) do nothing
$$;
create or replace function public.blk_shelfling_worker_claim(p_limit integer)
returns setof uuid language plpgsql security definer set search_path='' as $$
begin
 update public.blk_shelfling_reminder_jobs set status='failed',completed_at=now()
 where status in ('pending','sending') and (attempts>=8 or created_at<now()-interval '24 hours') and (status<>'sending' or claimed_at<now()-interval '5 minutes');
 return query
 with candidates as (
  select id from public.blk_shelfling_reminder_jobs
  where ((status='pending' and next_attempt_at<=now()) or (status='sending' and claimed_at<now()-interval '5 minutes')) and attempts<8 and created_at>=now()-interval '24 hours'
  order by created_at limit greatest(0,least(coalesce(p_limit,0),8)) for update skip locked
 )
 update public.blk_shelfling_reminder_jobs j set status='sending',attempts=attempts+1,claimed_at=now()
 from candidates c where j.id=c.id returning j.id;
end $$;
create or replace function public.blk_shelfling_worker_payload(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',j.id,'channel','push','kind','shelfling-care','endpoint',d.endpoint,'p256dh',d.p256dh,'auth',d.auth_key)
 from public.blk_shelfling_reminder_jobs j join public.blk_draft_push_devices d on d.id=j.device_id and d.user_id=j.user_id
 join public.blk_shelfling_reminder_preferences p on p.user_id=j.user_id and p.enabled
 where j.id=p_id and j.status='sending' and j.reminder_day=(now() at time zone p.timezone)::date
 and (now() at time zone p.timezone)::time>=p.remind_at and public.blk_shelfling_due(j.user_id,j.reminder_day)
$$;
create or replace function public.blk_shelfling_worker_finish(p_id uuid,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_result not in ('sent','skipped','retry','failed','expired_device') then raise exception 'Invalid delivery result'; end if;
 update public.blk_shelfling_reminder_jobs set
 status=case when p_result='retry' then case when attempts>=8 then 'failed' else 'pending' end when p_result='expired_device' then 'failed' else p_result end,
 next_attempt_at=case when p_result='retry' then now()+make_interval(mins=>least(60,2^attempts::int)::int) else next_attempt_at end,
 completed_at=case when p_result<>'retry' or attempts>=8 then now() else null end
 where id=p_id and status='sending';
end $$;
revoke all on function public.blk_author_is_rest_day(text,date),public.blk_shelfling_due(uuid,date),public.blk_shelfling_enqueue_reminders(),public.blk_author_set_rest_day(text,date,boolean),public.blk_shelfling_reminder_status(date),public.blk_shelfling_set_reminder(boolean,text,text,date),public.blk_shelfling_worker_claim(integer),public.blk_shelfling_worker_payload(uuid),public.blk_shelfling_worker_finish(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.blk_author_set_rest_day(text,date,boolean),public.blk_shelfling_reminder_status(date),public.blk_shelfling_set_reminder(boolean,text,text,date) to authenticated;
grant execute on function public.blk_shelfling_worker_claim(integer),public.blk_shelfling_worker_payload(uuid),public.blk_shelfling_worker_finish(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
