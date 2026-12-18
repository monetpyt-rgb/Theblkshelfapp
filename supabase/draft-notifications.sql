-- Additive Draft Shelf notification delivery. Existing subscriptions remain in-app;
-- email and push are opt-in and only new notices create delivery jobs.
begin;
create table if not exists public.blk_draft_notification_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email_enabled boolean not null default false,
 updated_at timestamptz not null default now()
);
create table if not exists public.blk_draft_push_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique,
 p256dh text not null, auth_key text not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists blk_draft_devices_user on public.blk_draft_push_devices(user_id);
create table if not exists public.blk_draft_delivery_jobs (
 id uuid primary key default gen_random_uuid(),
 notice_id uuid not null references public.blk_author_notifications(id) on delete cascade,
 channel text not null check(channel in ('email','push')),
 device_id uuid references public.blk_draft_push_devices(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','sending','sent','skipped','failed')),
 attempts integer not null default 0,
 created_at timestamptz not null default now(), next_attempt_at timestamptz not null default now(),
 claimed_at timestamptz, completed_at timestamptz,
 check ((channel='email' and device_id is null) or (channel='push' and device_id is not null))
);
create unique index if not exists blk_draft_delivery_email_unique on public.blk_draft_delivery_jobs(notice_id) where channel='email';
create unique index if not exists blk_draft_delivery_push_unique on public.blk_draft_delivery_jobs(notice_id,device_id) where channel='push';
create index if not exists blk_draft_delivery_pending on public.blk_draft_delivery_jobs(status,next_attempt_at);
-- Private worker state. VAPID credentials never returned except to trusted service role.
create table if not exists public.blk_draft_worker_state (
 singleton boolean primary key default true check(singleton),
 worker_token text not null default (gen_random_uuid()::text||gen_random_uuid()::text),
 vapid_public text, vapid_private text
);
insert into public.blk_draft_worker_state(singleton) values(true) on conflict do nothing;
alter table public.blk_draft_notification_preferences enable row level security;
alter table public.blk_draft_push_devices enable row level security;
alter table public.blk_draft_delivery_jobs enable row level security;
alter table public.blk_draft_worker_state enable row level security;
revoke all on public.blk_draft_notification_preferences,public.blk_draft_push_devices,public.blk_draft_delivery_jobs,public.blk_draft_worker_state from public,anon,authenticated;

create or replace function public.blk_draft_notification_settings() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'email_enabled',coalesce((select email_enabled from public.blk_draft_notification_preferences where user_id=auth.uid()),false),
  'push_count',(select count(*) from public.blk_draft_push_devices where user_id=auth.uid()),
  'vapid_public',(select vapid_public from public.blk_draft_worker_state where singleton),
  'email_verified',exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null))
 where auth.uid() is not null
$$;
create or replace function public.blk_draft_set_email(p_enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if p_enabled and not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and email is not null) then raise exception 'Verify your account email first'; end if;
 insert into public.blk_draft_notification_preferences(user_id,email_enabled) values(auth.uid(),coalesce(p_enabled,false))
 on conflict(user_id) do update set email_enabled=excluded.email_enabled,updated_at=now();
 if not coalesce(p_enabled,false) then
 update public.blk_draft_delivery_jobs j set status='skipped',completed_at=now() from public.blk_author_notifications n
 where j.notice_id=n.id and n.user_id=auth.uid() and j.channel='email' and j.status in ('pending','sending');
 end if;
end $$;
create or replace function public.blk_draft_register_push(p_endpoint text,p_p256dh text,p_auth text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 -- Strict standard push provider allowlist; worker also validates the parsed URL.
 if p_endpoint is null or length(p_endpoint)>2048 or p_endpoint !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-zA-Z0-9-]+\.)*push\.apple\.com|([a-zA-Z0-9-]+\.)*push\.services\.mozilla\.com|([a-zA-Z0-9-]+\.)*notify\.windows\.com)/[^[:space:]]+$'
 or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$' or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'Unsupported push subscription'; end if;
 if not exists(select 1 from public.blk_draft_push_devices where user_id=auth.uid() and endpoint=p_endpoint) and (select count(*) from public.blk_draft_push_devices where user_id=auth.uid())>=10 then raise exception 'Device limit reached'; end if;
 insert into public.blk_draft_push_devices(user_id,endpoint,p256dh,auth_key) values(auth.uid(),p_endpoint,p_p256dh,p_auth)
 on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,updated_at=now()
 where public.blk_draft_push_devices.user_id=auth.uid()
 returning id into result;
 if result is null then raise exception 'This device is connected to another account'; end if;
 return result;
end $$;
create or replace function public.blk_draft_remove_push(p_endpoint text) returns void
language sql security definer set search_path='' as $$
 delete from public.blk_draft_push_devices where user_id=auth.uid() and (p_endpoint is null or endpoint=p_endpoint)
$$;
create or replace function public.blk_draft_push_registered(p_endpoint text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.blk_draft_push_devices where user_id=auth.uid() and endpoint=p_endpoint)
$$;

create or replace function public.blk_draft_enqueue_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.blk_draft_notification_preferences p join auth.users u on u.id=p.user_id where p.user_id=new.user_id and p.email_enabled and u.email_confirmed_at is not null and u.email is not null) then
 insert into public.blk_draft_delivery_jobs(notice_id,channel) values(new.id,'email') on conflict do nothing; end if;
 insert into public.blk_draft_delivery_jobs(notice_id,channel,device_id)
 select new.id,'push',d.id from public.blk_draft_push_devices d where d.user_id=new.user_id on conflict do nothing;
 return new;
end $$;
drop trigger if exists blk_draft_enqueue_notice on public.blk_author_notifications;
create trigger blk_draft_enqueue_notice after insert on public.blk_author_notifications for each row execute function public.blk_draft_enqueue_notice();
create or replace function public.blk_draft_cancel_unfollow() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.blk_draft_delivery_jobs j set status='skipped',completed_at=now() from public.blk_author_notifications n
 where j.notice_id=n.id and n.wip_id=old.wip_id and n.user_id=old.user_id and j.status in ('pending','sending');
 return old;
end $$;
drop trigger if exists blk_draft_cancel_unfollow on public.blk_author_subscriptions;
create trigger blk_draft_cancel_unfollow after delete on public.blk_author_subscriptions for each row execute function public.blk_draft_cancel_unfollow();

-- The existing trigger handles milestones, covers, release announcements and publication.
-- Add a distinct reveal event even if a formerly secret project has no uploaded cover.
create or replace function public.blk_draft_project_reveal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.visibility='under_wraps' and new.visibility='public' and new.archived_at is null and new.published_at is null then
 perform public.blk_author_emit(new.id,'revealed','reveal');
 end if;
 return new;
end $$;
drop trigger if exists blk_draft_project_reveal on public.blk_author_wips;
create trigger blk_draft_project_reveal after update of visibility on public.blk_author_wips for each row execute function public.blk_draft_project_reveal();

create or replace function public.blk_author_notices() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'author',a."AUTHOR_NAME",'author_id',w.author_id,'title',case when w.visibility='public' then w.title else 'Secret Project' end,'kind',n.kind,'milestone',case when w.visibility='public' and w.share_progress then n.milestone end,'release_date',case when w.visibility='public' and w.share_release_date then w.release_date end,'read_at',n.read_at,'created_at',n.created_at) order by n.created_at desc),'[]'::jsonb)
 from public.blk_author_notifications n join public.blk_author_wips w on w.id=n.wip_id join public.authors a on a."AUTHOR_ID"=w.author_id
 where n.user_id=auth.uid() and lower(a."APPROVAL")='approved' and w.visibility<>'private' and w.archived_at is null and (n.kind='publication' or (w.visibility='public' and ((n.kind='milestone' and w.share_progress) or (n.kind='cover' and w.cover_path is not null) or (n.kind='release' and w.share_release_date) or n.kind='reveal')))
$$;

-- All worker functions are service-role only. They never accept a recipient or
-- message from a client. Queued jobs are re-checked against current visibility,
-- consent, subscription, author approval, email confirmation, and project flags.
create or replace function public.blk_draft_worker_authorize(p_token text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.blk_draft_worker_state where singleton and worker_token=p_token)
$$;
create or replace function public.blk_draft_worker_vapid(p_public text,p_private text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 update public.blk_draft_worker_state set vapid_public=p_public,vapid_private=p_private where singleton and vapid_public is null and p_public is not null and p_private is not null;
 select jsonb_build_object('publicKey',vapid_public,'privateKey',vapid_private) into result from public.blk_draft_worker_state where singleton;
 return result;
end $$;
create or replace function public.blk_draft_worker_claim() returns setof uuid
language plpgsql security definer set search_path='' as $$
begin
 update public.blk_draft_delivery_jobs set status='failed',completed_at=now() where status in ('pending','sending') and (attempts>=8 or created_at<now()-interval '24 hours') and (status<>'sending' or claimed_at<now()-interval '5 minutes');
 return query
 with candidates as (
 select id from public.blk_draft_delivery_jobs
 where (status='pending' and next_attempt_at<=now() or status='sending' and claimed_at<now()-interval '5 minutes') and attempts<8 and created_at>=now()-interval '24 hours'
 order by created_at limit 8 for update skip locked
 )
 update public.blk_draft_delivery_jobs j set status='sending',attempts=attempts+1,claimed_at=now()
 from candidates c where j.id=c.id returning j.id;
end $$;
create or replace function public.blk_draft_worker_payload(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',j.id,'channel',j.channel,'attempt',j.attempts,'kind',n.kind,
 'author',a."AUTHOR_NAME",'title',case when w.visibility='public' then w.title else 'Secret Project' end,
 'milestone',case when w.visibility='public' and w.share_progress then n.milestone end,
 'release_date',case when w.visibility='public' and w.share_release_date then w.release_date end,
 'email',case when j.channel='email' then u.email end,
 'endpoint',case when j.channel='push' then d.endpoint end,
 'p256dh',case when j.channel='push' then d.p256dh end,'auth',case when j.channel='push' then d.auth_key end)
 from public.blk_draft_delivery_jobs j
 join public.blk_author_notifications n on n.id=j.notice_id
 join public.blk_author_wips w on w.id=n.wip_id
 join public.authors a on a."AUTHOR_ID"=w.author_id and lower(a."APPROVAL")='approved'
 join public.blk_author_subscriptions s on s.wip_id=n.wip_id and s.user_id=n.user_id
 join auth.users u on u.id=n.user_id
 left join public.blk_draft_notification_preferences p on p.user_id=n.user_id
 left join public.blk_draft_push_devices d on d.id=j.device_id and d.user_id=n.user_id
 where j.id=p_id and j.status='sending' and w.archived_at is null and w.visibility<>'private'
 and ((j.channel='email' and p.email_enabled and u.email_confirmed_at is not null and u.email is not null) or (j.channel='push' and d.id is not null))
 and (n.kind='publication' and w.published_at is not null or w.visibility='public' and
  (n.kind='reveal' or n.kind='milestone' and w.share_progress and w.progress>=n.milestone
   or n.kind='cover' and w.cover_path is not null and n.event_key='cover-'||w.cover_path
   or n.kind='release' and w.share_release_date and w.release_date is not null and n.event_key='release-'||w.release_date::text))
 limit 1
$$;
create or replace function public.blk_draft_worker_finish(p_id uuid,p_result text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_result='expired_device' then
 delete from public.blk_draft_push_devices d using public.blk_draft_delivery_jobs j where j.id=p_id and j.channel='push' and j.device_id=d.id and j.status='sending'; return; end if;
 if p_result not in ('sent','skipped','retry','failed') then raise exception 'Invalid delivery result'; end if;
 update public.blk_draft_delivery_jobs set
 status=case when p_result='retry' then case when attempts>=8 then 'failed' else 'pending' end else p_result end,
 next_attempt_at=case when p_result='retry' then now()+make_interval(mins=>least(60,2^attempts::int)::int) else next_attempt_at end,
 completed_at=case when p_result<>'retry' or attempts>=8 then now() else null end
 where id=p_id and status='sending';
end $$;
-- Explicit function grants, including removal of inherited PUBLIC execute.
do $$ declare f record; begin
 for f in select p.oid::regprocedure signature,p.proname name from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'blk_draft_%' loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
 if f.name in ('blk_draft_notification_settings','blk_draft_set_email','blk_draft_register_push','blk_draft_remove_push','blk_draft_push_registered') then
 execute format('grant execute on function %s to authenticated',f.signature);
 elsif f.name like 'blk_draft_worker_%' then execute format('grant execute on function %s to service_role',f.signature); end if;
 end loop;
end $$;
revoke all on function public.blk_author_notices() from public,anon,authenticated;
grant execute on function public.blk_author_notices() to authenticated;
commit;
