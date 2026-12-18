-- Author email proof. Only the authenticated server-side Edge Function can invoke
-- the challenge RPCs. No reader can read, create, or validate challenge rows.
begin;
create table if not exists public.blk_author_email_challenges (
 id uuid primary key,
 reader_id uuid not null references auth.users(id) on delete cascade,
 email text not null check(length(email) between 3 and 254),
 author_id text,
 code_hash text not null check(code_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '10 minutes',
 attempts int not null default 0 check(attempts between 0 and 5),
 consumed_at timestamptz
);
create index if not exists blk_author_email_challenge_reader on public.blk_author_email_challenges(reader_id,created_at desc);
create index if not exists blk_author_email_challenge_email on public.blk_author_email_challenges(email,created_at desc);
alter table public.blk_author_email_challenges enable row level security;
revoke all on public.blk_author_email_challenges from public,anon,authenticated;
create or replace function public.blk_author_email_begin(p_reader uuid,p_email text,p_id uuid,p_hash text)
returns text language plpgsql security definer set search_path='' as $$
declare addr text:=lower(trim(p_email)); aid text; matches int;
begin
 if not exists(select 1 from auth.users where id=p_reader and email_confirmed_at is not null) then return 'unauthenticated'; end if;
 if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then return 'invalid'; end if;
 perform pg_advisory_xact_lock(hashtext('author-email-reader:'||p_reader::text));
 perform pg_advisory_xact_lock(hashtext('author-email-address:'||addr));
 if exists(select 1 from public.blk_author_accounts where user_id=p_reader) then return 'already_linked'; end if;
 if exists(select 1 from public.blk_author_email_challenges where (reader_id=p_reader or email=addr) and created_at>now()-interval '60 seconds')
 or (select count(*) from public.blk_author_email_challenges where reader_id=p_reader and created_at>now()-interval '1 hour')>=3
 or (select count(*) from public.blk_author_email_challenges where email=addr and created_at>now()-interval '1 hour')>=3 then return 'rate_limited'; end if;
 select count(distinct a."AUTHOR_ID"),min(a."AUTHOR_ID") into matches,aid from public.authors a
 where lower(a."APPROVAL")='approved' and nullif(trim(a."AUTHOR_ID"),'') is not null
 and lower(trim(coalesce(nullif(trim(a."EMAIL"),''),a."EMAIL_ADDRESS")))=addr;
 if matches<>1 then aid:=null; end if;
 update public.blk_author_email_challenges set consumed_at=now() where reader_id=p_reader and consumed_at is null;
 insert into public.blk_author_email_challenges(id,reader_id,email,author_id,code_hash) values(p_id,p_reader,addr,aid,p_hash);
 -- Short retention for verification metadata. Rate-limit history remains for 24 hours.
 delete from public.blk_author_email_challenges where expires_at<now()-interval '24 hours';
 return case when aid is null then 'not_eligible' else 'send' end;
end $$;
create or replace function public.blk_author_email_cancel(p_reader uuid,p_id uuid)
returns void language sql security definer set search_path='' as $$
 update public.blk_author_email_challenges set consumed_at=now()
 where id=p_id and reader_id=p_reader and consumed_at is null
$$;
create or replace function public.blk_author_email_verify(p_reader uuid,p_id uuid,p_hash text)
returns text language plpgsql security definer set search_path='' as $$
declare c public.blk_author_email_challenges; matches int; aid text; prior uuid;
begin
 if not exists(select 1 from auth.users where id=p_reader and email_confirmed_at is not null) then return 'unauthenticated'; end if;
 select * into c from public.blk_author_email_challenges where id=p_id and reader_id=p_reader for update;
 if not found or c.consumed_at is not null or c.expires_at<=now() or c.attempts>=5 then return 'expired'; end if;
 update public.blk_author_email_challenges set attempts=attempts+1 where id=p_id;
 if p_hash is null or c.code_hash<>p_hash or c.author_id is null then
   return case when c.attempts>=4 then 'expired' else 'incorrect' end;
 end if;
 update public.blk_author_email_challenges set consumed_at=now() where id=p_id;
 -- Recheck the approved email and uniqueness at verification, never trust client claims.
 select count(distinct a."AUTHOR_ID"),min(a."AUTHOR_ID") into matches,aid from public.authors a
 where lower(a."APPROVAL")='approved' and nullif(trim(a."AUTHOR_ID"),'') is not null
 and lower(trim(coalesce(nullif(trim(a."EMAIL"),''),a."EMAIL_ADDRESS")))=c.email;
 if matches<>1 or aid is distinct from c.author_id then return 'unavailable'; end if;
 lock table public.blk_author_accounts in share row exclusive mode;
 if exists(select 1 from public.blk_author_accounts where user_id=p_reader and author_id=aid) then return 'linked'; end if;
 if exists(select 1 from public.blk_author_accounts where user_id=p_reader) then return 'already_linked'; end if;
 select user_id into prior from public.blk_author_accounts where author_id=aid;
 if prior is not null then
   -- An empty previous association can move after explicit verification. Don't move
   -- existing manuscripts, goal data, or private uploads without team intervention.
   lock table public.blk_author_wips,public.blk_author_goals in share row exclusive mode;
   if exists(select 1 from public.blk_author_wips where author_id=aid)
   or exists(select 1 from public.blk_author_goals where author_id=aid)
   or exists(select 1 from storage.objects where bucket_id='blk-author-wip-covers' and split_part(name,'/',1)=prior::text)
   then return 'review_required'; end if;
   update public.blk_author_accounts set user_id=p_reader,linked_at=now() where author_id=aid;
 else
   insert into public.blk_author_accounts(user_id,author_id) values(p_reader,aid);
 end if;
 return 'linked';
end $$;
revoke all on function public.blk_author_email_begin(uuid,text,uuid,text),public.blk_author_email_cancel(uuid,uuid),public.blk_author_email_verify(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.blk_author_email_begin(uuid,text,uuid,text),public.blk_author_email_cancel(uuid,uuid),public.blk_author_email_verify(uuid,uuid,text) to service_role;
commit;
