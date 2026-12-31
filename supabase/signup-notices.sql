-- Owner-only notifications for newly verified logins.
-- No historical backfill. Existing unconfirmed accounts enter the queue only when verified.
-- Apply after deploying signup-notices Edge Function, configured with its own Vault secret check.
begin;
create table if not exists public.blk_signup_notice_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  registered_at timestamptz not null,
  verified_at timestamptz not null,
  payload jsonb,
  sent_at timestamptz,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  last_error text
);
alter table public.blk_signup_notice_queue enable row level security;
revoke all on public.blk_signup_notice_queue from public, anon, authenticated;
create index if not exists blk_signup_notice_pending on public.blk_signup_notice_queue(next_attempt_at) where sent_at is null;

-- Generate the worker credential inside Postgres; never put it in source, a browser,
-- or a client bundle. The service-only worker RPC is the only verifier.
do $$
begin
  if not exists (select 1 from vault.secrets where name='blk_signup_notice_worker') then
    perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
      'blk_signup_notice_worker','Dedicated credential for owner signup notifications');
  end if;
end $$;

create or replace function public.blk_signup_notice_authorized(p_secret text)
returns boolean language sql security definer set search_path='' as $$
  select coalesce(p_secret ~ '^[a-f0-9]{64}$' and exists(
    select 1 from vault.decrypted_secrets where name='blk_signup_notice_worker' and decrypted_secret=p_secret
  ), false)
$$;
revoke all on function public.blk_signup_notice_authorized(text) from public,anon,authenticated;
grant execute on function public.blk_signup_notice_authorized(text) to service_role;

create or replace function public.blk_enqueue_signup_notice()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.email_confirmed_at is null or nullif(trim(new.email),'') is null then return new; end if;
  if tg_op='UPDATE' and old.email_confirmed_at is not null then return new; end if;
  insert into public.blk_signup_notice_queue(user_id,email,registered_at,verified_at)
    values(new.id,new.email,coalesce(new.created_at,now()),new.email_confirmed_at)
    on conflict(user_id) do nothing;
  return new;
exception when others then
  -- Never fail or roll back account creation/verification because an alert failed.
  raise warning 'BLK signup notification enqueue failed (SQLSTATE %)', SQLSTATE;
  return new;
end $$;
revoke all on function public.blk_enqueue_signup_notice() from public,anon,authenticated;
drop trigger if exists blk_signup_notice_on_verified on auth.users;
create trigger blk_signup_notice_on_verified after insert or update of email_confirmed_at on auth.users
for each row execute function public.blk_enqueue_signup_notice();

-- Freeze the email contents on the first successful claim, so retries have identical
-- payloads and can safely use the same Resend idempotency key.
create or replace function public.blk_signup_notice_claim(p_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare verified_total bigint; result jsonb;
begin
  if not public.blk_signup_notice_authorized(p_secret) then raise exception 'Unauthorized worker' using errcode='42501'; end if;
  select count(*) into verified_total from auth.users where email_confirmed_at is not null;
  with picked as (
      select q.user_id from public.blk_signup_notice_queue q
      where q.sent_at is null and q.next_attempt_at<=now()
        and (q.lease_until is null or q.lease_until<=now())
      order by q.verified_at,q.user_id limit 10 for update skip locked
    ), claimed as (
      update public.blk_signup_notice_queue q
      set attempts=q.attempts+1, lease_until=now()+interval '4 minutes', lease_token=gen_random_uuid(),
        payload=coalesce(q.payload,jsonb_build_object(
          'email',q.email,'registered_at',q.registered_at,'verified_at',q.verified_at,
          'username',(select s.handle from public.blk_shelf_spaces s where s.user_id=q.user_id),
          'verified_total',verified_total))
      from picked p where p.user_id=q.user_id
      returning q.user_id,q.lease_token,q.payload
    )
    select coalesce(jsonb_agg(jsonb_build_object('user_id',user_id,'lease_token',lease_token,'payload',payload)),'[]'::jsonb) into result from claimed;
  return result;
end $$;
revoke all on function public.blk_signup_notice_claim(text) from public,anon,authenticated;
grant execute on function public.blk_signup_notice_claim(text) to service_role;

create or replace function public.blk_signup_notice_finish(p_user uuid,p_lease uuid,p_success boolean,p_error text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
  update public.blk_signup_notice_queue
  set sent_at=case when p_success then now() else null end,
    -- Keep only the non-PII delivery receipt once the provider accepts the email.
    email=case when p_success then null else email end,
    payload=case when p_success then null else payload end,
    lease_token=null, lease_until=null,
    last_error=case when p_success then null else left(coalesce(p_error,'delivery_failed'),80) end,
    next_attempt_at=now()+make_interval(mins=>least(60,power(2,least(attempts,6))::integer))
  where user_id=p_user and lease_token=p_lease and sent_at is null;
  get diagnostics changed=row_count;
  return changed=1;
end $$;
revoke all on function public.blk_signup_notice_finish(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.blk_signup_notice_finish(uuid,uuid,boolean,text) to service_role;

-- No Edge invocation when the queue is empty. Dispatch is asynchronous and not
-- part of the auth transaction. Only this dedicated secret can unlock a claim.
create or replace function public.blk_signup_notice_dispatch()
returns bigint language plpgsql security definer set search_path='' as $$
declare token text; request_id bigint;
begin
  if not exists(select 1 from public.blk_signup_notice_queue
    where sent_at is null and next_attempt_at<=now() and (lease_until is null or lease_until<=now())) then return null; end if;
  select decrypted_secret into token from vault.decrypted_secrets where name='blk_signup_notice_worker' limit 1;
  if token is null then return null; end if;
  select net.http_post(
    url:='https://njgprucvnayyiooiftaw.supabase.co/functions/v1/signup-notices',
    headers:=jsonb_build_object('Content-Type','application/json','X-BLK-Signup-Secret',token,
      'Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qZ3BydWN2bmF5eWlvb2lmdGF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc3NDg0ODMsImV4cCI6MjA5MzMyNDQ4M30.1r6r8vyYB0PnrZtugcBz3CPuCP9MMlTTMYXfewEINNw'),
    body:='{}'::jsonb,timeout_milliseconds:=60000
  ) into request_id;
  return request_id;
end $$;
revoke all on function public.blk_signup_notice_dispatch() from public,anon,authenticated;
grant execute on function public.blk_signup_notice_dispatch() to service_role;
select cron.schedule('blk-signup-notices','* * * * *','select public.blk_signup_notice_dispatch()');
commit;
