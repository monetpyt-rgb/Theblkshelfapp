-- Run only after applying draft-notifications.sql and deploying draft-notifications.
begin;
create extension if not exists pg_net;
create extension if not exists pg_cron;
create or replace function public.blk_draft_schedule_tick() returns bigint
language plpgsql security definer set search_path='' as $$
declare request_id bigint; token text;
begin
 select worker_token into token from public.blk_draft_worker_state
 where singleton and (vapid_public is null or exists(select 1 from public.blk_draft_delivery_jobs where
  (status='pending' and next_attempt_at<=now()) or (status='sending' and claimed_at<now()-interval '5 minutes')));
 if token is null then return null; end if;
 select net.http_post(url:='https://njgprucvnayyiooiftaw.supabase.co/functions/v1/draft-notifications',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qZ3BydWN2bmF5eWlvb2lmdGF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc3NDg0ODMsImV4cCI6MjA5MzMyNDQ4M30.1r6r8vyYB0PnrZtugcBz3CPuCP9MMlTTMYXfewEINNw','x-blk-worker-token',token),
 body:='{}'::jsonb,timeout_milliseconds:=100000) into request_id;
 return request_id;
end $$;
revoke all on function public.blk_draft_schedule_tick() from public,anon,authenticated,service_role;
select cron.schedule('blk-draft-notifications','*/2 * * * *','select public.blk_draft_schedule_tick()');
commit;
-- Initiate VAPID registration immediately, without sending existing notices.
select public.blk_draft_schedule_tick() as first_request_id;
