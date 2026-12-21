-- Apply after the reminder migration and new worker; keeps the existing two-minute cron.
begin;
create or replace function public.blk_draft_schedule_tick() returns bigint
language plpgsql security definer set search_path='' as $$
declare request_id bigint; token text;
begin
 perform public.blk_shelfling_enqueue_reminders();
 select worker_token into token from public.blk_draft_worker_state
 where singleton and (vapid_public is null or exists(select 1 from public.blk_draft_delivery_jobs where
  (status='pending' and next_attempt_at<=now()) or (status='sending' and claimed_at<now()-interval '5 minutes')) or exists(select 1 from public.blk_shelfling_reminder_jobs where
  (status='pending' and next_attempt_at<=now()) or (status='sending' and claimed_at<now()-interval '5 minutes')));
 if token is null then return null; end if;
 select net.http_post(url:='https://njgprucvnayyiooiftaw.supabase.co/functions/v1/draft-notifications',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qZ3BydWN2bmF5eWlvb2lmdGF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc3NDg0ODMsImV4cCI6MjA5MzMyNDQ4M30.1r6r8vyYB0PnrZtugcBz3CPuCP9MMlTTMYXfewEINNw','x-blk-worker-token',token),
 body:='{}'::jsonb,timeout_milliseconds:=100000) into request_id;
 return request_id;
end $$;
revoke all on function public.blk_draft_schedule_tick() from public,anon,authenticated,service_role;
commit;
