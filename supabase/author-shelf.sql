-- Additive migration. No existing reader/catalog data is modified.
begin;
create table if not exists public.blk_author_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 author_id text unique not null, linked_at timestamptz not null default now()
);
create table if not exists public.blk_author_wips (
 id uuid primary key default gen_random_uuid(), author_id text not null, title text not null check(length(trim(title)) between 1 and 200),
 cover_path text, genres text not null default '', tropes text not null default '',
 release_date date, word_count integer not null default 0 check(word_count>=0), word_goal integer check(word_goal>0),
 progress integer not null default 0 check(progress between 0 and 100),
 status text not null default 'Brainstorming' check(status in ('Brainstorming','Plotting','Drafting','Revising','Editing','On Hold','Complete')),
 visibility text not null default 'private' check(visibility in ('private','under_wraps','public')),
 share_progress boolean not null default false, share_word_count boolean not null default false, share_release_date boolean not null default false,
 position integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 completed_at timestamptz, archived_at timestamptz, graduation_submission_id text, published_at timestamptz
);
create index if not exists blk_author_wips_owner on public.blk_author_wips(author_id,position);
create table if not exists public.blk_author_goals (
 author_id text not null, year integer not null check(year between 2000 and 2200), manuscript_goal integer not null default 0 check(manuscript_goal>=0), publication_goal integer not null default 0 check(publication_goal>=0), word_goal integer check(word_goal>0), words_written integer not null default 0 check(words_written>=0), genre_bucket_list text not null default '', primary key(author_id,year)
);
create table if not exists public.blk_author_subscriptions (
 wip_id uuid not null references public.blk_author_wips(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key(wip_id,user_id)
);
create table if not exists public.blk_author_notifications (
 id uuid primary key default gen_random_uuid(), wip_id uuid not null references public.blk_author_wips(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade, event_key text not null, kind text not null, milestone integer,
 created_at timestamptz not null default now(), read_at timestamptz, unique(wip_id,user_id,event_key)
);
alter table public.blk_author_accounts enable row level security;
alter table public.blk_author_wips enable row level security;
alter table public.blk_author_goals enable row level security;
alter table public.blk_author_subscriptions enable row level security;
alter table public.blk_author_notifications enable row level security;
revoke all on public.blk_author_accounts, public.blk_author_wips, public.blk_author_goals, public.blk_author_subscriptions, public.blk_author_notifications from anon, authenticated, public;
-- Access is through narrow, ownership-checking RPCs, not raw table grants.
create or replace function public.blk_author_current() returns text language sql stable security definer set search_path='' as $$
 select l.author_id from public.blk_author_accounts l where l.user_id=auth.uid()
 and exists(select 1 from public.authors a where a."AUTHOR_ID"=l.author_id and lower(a."APPROVAL")='approved')
$$;
create or replace function public.blk_author_claim() returns text language plpgsql security definer set search_path='' as $$
declare v_id text; v_count integer;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if exists(select 1 from public.blk_author_accounts where user_id=auth.uid()) then return public.blk_author_current(); end if;
 select count(distinct a."AUTHOR_ID"),min(a."AUTHOR_ID") into v_count,v_id
 from public.authors a join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null
 where lower(a."APPROVAL")='approved' and nullif(trim(a."AUTHOR_ID"),'') is not null
 and nullif(trim(u.email),'') is not null
 and lower(trim(u.email))=lower(trim(coalesce(nullif(trim(a."EMAIL"),''),a."EMAIL_ADDRESS")));
 if v_count=1 then insert into public.blk_author_accounts(user_id,author_id) values(auth.uid(),v_id) on conflict do nothing; end if;
 return public.blk_author_current();
end $$;
create or replace function public.blk_author_cover_visible(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.blk_author_wips w join public.authors a on a."AUTHOR_ID"=w.author_id where w.cover_path=p_path and w.visibility='public' and w.archived_at is null and w.published_at is null and lower(a."APPROVAL")='approved')
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('blk-author-wip-covers','blk-author-wip-covers',false,8388608,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
drop policy if exists blk_author_cover_upload on storage.objects;
create policy blk_author_cover_upload on storage.objects for insert to authenticated with check(bucket_id='blk-author-wip-covers' and public.blk_author_current() is not null and split_part(name,'/',1)=auth.uid()::text);
drop policy if exists blk_author_cover_guard on storage.objects;
create policy blk_author_cover_guard on storage.objects as restrictive for select to anon,authenticated using(bucket_id<>'blk-author-wip-covers' or ((public.blk_author_current() is not null and split_part(name,'/',1)=auth.uid()::text) or public.blk_author_cover_visible(name)));
drop policy if exists blk_author_cover_insert_guard on storage.objects;
create policy blk_author_cover_insert_guard on storage.objects as restrictive for insert to anon,authenticated with check(bucket_id<>'blk-author-wip-covers' or (public.blk_author_current() is not null and split_part(name,'/',1)=auth.uid()::text));
drop policy if exists blk_author_cover_update_guard on storage.objects;
create policy blk_author_cover_update_guard on storage.objects as restrictive for update to anon,authenticated using(bucket_id<>'blk-author-wip-covers') with check(bucket_id<>'blk-author-wip-covers');
drop policy if exists blk_author_cover_delete_guard on storage.objects;
create policy blk_author_cover_delete_guard on storage.objects as restrictive for delete to anon,authenticated using(bucket_id<>'blk-author-wip-covers');
drop policy if exists blk_author_cover_read on storage.objects;
create policy blk_author_cover_read on storage.objects for select to anon,authenticated using(bucket_id='blk-author-wip-covers' and ((public.blk_author_current() is not null and split_part(name,'/',1)=auth.uid()::text) or public.blk_author_cover_visible(name)));
drop policy if exists blk_author_submission_upload on storage.objects;
create policy blk_author_submission_upload on storage.objects for insert to authenticated with check(bucket_id in ('book-submissions','author-submissions') and public.blk_author_current() is not null and split_part(name,'/',1)='pending' and split_part(name,'/',2)='author-shelf' and split_part(name,'/',3)=auth.uid()::text);
create or replace function public.blk_author_public(p_author text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('author',jsonb_build_object('name',a."AUTHOR_NAME",'image',a."AUTHORIMAGEPATH"),'wips',
 coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'title',case when w.visibility='public' then w.title else 'Secret Project' end,
 'cover_path',case when w.visibility='public' then w.cover_path end,'visibility',w.visibility,'genres',case when w.visibility='public' then w.genres end,'tropes',case when w.visibility='public' then w.tropes end,
 'status',case when w.visibility='public' and w.share_progress then w.status end,'progress',case when w.visibility='public' and w.share_progress then w.progress end,
 'word_count',case when w.visibility='public' and w.share_word_count then w.word_count end,'word_goal',case when w.visibility='public' and w.share_word_count then w.word_goal end,
 'release_date',case when w.visibility='public' and w.share_release_date then w.release_date end,
 'subscribed',exists(select 1 from public.blk_author_subscriptions s where s.wip_id=w.id and s.user_id=auth.uid())) order by w.position,w.created_at)
 from public.blk_author_wips w where w.author_id=a."AUTHOR_ID" and w.visibility in ('public','under_wraps') and w.archived_at is null and w.published_at is null),'[]'::jsonb))
 from public.authors a where a."AUTHOR_ID"=p_author and lower(a."APPROVAL")='approved' limit 1
$$;
create or replace function public.blk_author_manager() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_current(); result jsonb;
begin
 if aid is null then return null; end if;
 select jsonb_build_object('author',jsonb_build_object('id',a."AUTHOR_ID",'name',a."AUTHOR_NAME",'bio',a."BIO",'genres',a."GENRES",'website',a."WEBSITE",'amazon',a."AMAZON",'instagram',a."INSTAGRAM",'facebook',a."FACEBOOK",'tiktok',a."TIKTOK",'goodreads',a."GOODREADS",'substack',a."SUBSTACK",'other_socials',a."OTHER_SOCIALS",'email',coalesce(nullif(a."EMAIL",''),a."EMAIL_ADDRESS")),
 'wips',coalesce((select jsonb_agg(to_jsonb(w) order by w.position,w.created_at) from public.blk_author_wips w where w.author_id=aid and w.archived_at is null),'[]'::jsonb),
 'books',coalesce((select jsonb_agg(to_jsonb(b) - array['SUBMISSION_ID','Email','Email_Address','Author_Submission','admin_notes','Rejection Email Sent'] order by b."Title") from public.books b where b."Author_ID"=aid and lower(b."Is_Live")='yes'),'[]'::jsonb),
 'submissions',coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
 select jsonb_build_object('id',s.submission_id,'kind','New book','title',s.title,'status',s.submission_status,'notes',s.admin_notes,'created_at',s.created_at) x from public.book_submissions s where s.author_id=aid
 union all select jsonb_build_object('id',s.request_id,'kind','Book update','title',s.proposed_data->>'title','status',s.request_status,'notes',s.reviewer_notes,'created_at',s.created_at) from public.book_update_requests s where s.author_id=aid
 union all select jsonb_build_object('id',s.request_id,'kind','Author profile','title',s.author_name,'status',s.request_status,'notes',s.reviewer_notes,'created_at',s.created_at) from public.author_update_requests s where s.author_id=aid
 ) q),'[]'::jsonb)) into result from public.authors a where a."AUTHOR_ID"=aid and lower(a."APPROVAL")='approved' limit 1;
 return result;
end $$;
create or replace function public.blk_author_save_wip(p_wip jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_current(); wid uuid:=nullif(p_wip->>'id','')::uuid; c text:=nullif(p_wip->>'cover_path',''); oldrow public.blk_author_wips;
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 perform pg_advisory_xact_lock(hashtext(aid));
 if wid is not null then select * into oldrow from public.blk_author_wips where id=wid and author_id=aid and archived_at is null and published_at is null for update; if not found then raise exception 'Project not found or already published'; end if; end if;
 if c is not null and c is distinct from oldrow.cover_path and (split_part(c,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='blk-author-wip-covers' and name=c)) then raise exception 'Invalid cover'; end if;
 if wid is null then
 insert into public.blk_author_wips(author_id,title,position) values(aid,trim(p_wip->>'title'),coalesce((select max(position)+1 from public.blk_author_wips where author_id=aid),0)) returning id into wid;
 end if;
 update public.blk_author_wips set title=trim(p_wip->>'title'), cover_path=c, genres=left(coalesce(p_wip->>'genres',''),1000), tropes=left(coalesce(p_wip->>'tropes',''),1000), release_date=nullif(p_wip->>'release_date','')::date, word_count=coalesce(nullif(p_wip->>'word_count','')::integer,0), word_goal=nullif(p_wip->>'word_goal','')::integer, progress=case when p_wip->>'status'='Complete' then 100 else coalesce((p_wip->>'progress')::integer,0) end, status=p_wip->>'status', visibility=p_wip->>'visibility',
 share_progress=coalesce((p_wip->>'share_progress')::boolean,false),share_word_count=coalesce((p_wip->>'share_word_count')::boolean,false),share_release_date=coalesce((p_wip->>'share_release_date')::boolean,false),updated_at=now(),
 completed_at=case when p_wip->>'status'='Complete' then coalesce(completed_at,now()) else null end where id=wid;
 return wid;
end $$;
create or replace function public.blk_author_wip_action(p_id uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_current(); w public.blk_author_wips; other public.blk_author_wips;
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 perform pg_advisory_xact_lock(hashtext(aid));
 select * into w from public.blk_author_wips where id=p_id and author_id=aid and archived_at is null and published_at is null for update;
 if not found then raise exception 'Project not found'; end if;
 if p_action='remove' then update public.blk_author_wips set archived_at=now(),visibility='private',updated_at=now() where id=p_id;
 elsif p_action in ('up','down') then
 select * into other from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null and ((p_action='up' and position<w.position) or (p_action='down' and position>w.position)) order by case when p_action='up' then -position else position end limit 1;
 if found then update public.blk_author_wips set position=case when id=p_id then other.position else w.position end where id in(p_id,other.id); end if;
 else raise exception 'Unknown action'; end if;
end $$;
create or replace function public.blk_author_subscribe(p_wip uuid,p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if not p_enabled then delete from public.blk_author_subscriptions where wip_id=p_wip and user_id=auth.uid(); return; end if;
 if not exists(select 1 from public.blk_author_wips w join public.authors a on a."AUTHOR_ID"=w.author_id where w.id=p_wip and w.visibility in ('public','under_wraps') and w.archived_at is null and w.published_at is null and lower(a."APPROVAL")='approved') then raise exception 'Project unavailable'; end if;
 insert into public.blk_author_subscriptions(wip_id,user_id) values(p_wip,auth.uid()) on conflict do nothing;
end $$;
create or replace function public.blk_author_emit(p_id uuid,p_key text,p_kind text,p_milestone integer default null) returns void language sql security definer set search_path='' as $$
 insert into public.blk_author_notifications(wip_id,user_id,event_key,kind,milestone) select s.wip_id,s.user_id,p_key,p_kind,p_milestone from public.blk_author_subscriptions s join public.blk_author_wips w on w.id=s.wip_id join public.authors a on a."AUTHOR_ID"=w.author_id where s.wip_id=p_id and w.visibility<>'private' and w.archived_at is null and lower(a."APPROVAL")='approved' on conflict do nothing
$$;
create or replace function public.blk_author_wip_events() returns trigger language plpgsql security definer set search_path='' as $$
declare m integer;
begin
 if new.archived_at is not null or new.visibility='private' then
 delete from public.blk_author_notifications where wip_id=new.id;
 return new; end if;
 if new.published_at is not null and old.published_at is null then perform public.blk_author_emit(new.id,'published','publication'); return new; end if;
 if new.visibility='public' then
 if new.share_progress then foreach m in array array[25,50,75,100] loop if old.progress<m and new.progress>=m then perform public.blk_author_emit(new.id,'milestone-'||m,'milestone',m); end if; end loop; end if;
 if new.cover_path is not null and (old.cover_path is distinct from new.cover_path or old.visibility<>'public') then perform public.blk_author_emit(new.id,'cover-'||new.cover_path,'cover'); end if;
 if new.share_release_date and new.release_date is not null and (old.release_date is distinct from new.release_date or not old.share_release_date or old.visibility<>'public') then perform public.blk_author_emit(new.id,'release-'||new.release_date,'release'); end if;
 end if;
 return new;
end $$;
drop trigger if exists blk_author_wip_events on public.blk_author_wips;
create trigger blk_author_wip_events after update on public.blk_author_wips for each row execute function public.blk_author_wip_events();
create or replace function public.blk_author_notices() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'author',a."AUTHOR_NAME",'author_id',w.author_id,'title',case when w.visibility='public' then w.title else 'Secret Project' end,'kind',n.kind,'milestone',case when w.visibility='public' and w.share_progress then n.milestone end,'release_date',case when w.visibility='public' and w.share_release_date then w.release_date end,'read_at',n.read_at,'created_at',n.created_at) order by n.created_at desc),'[]'::jsonb)
 from public.blk_author_notifications n join public.blk_author_wips w on w.id=n.wip_id join public.authors a on a."AUTHOR_ID"=w.author_id
 where n.user_id=auth.uid() and lower(a."APPROVAL")='approved' and w.visibility<>'private' and w.archived_at is null and (n.kind='publication' or (w.visibility='public' and ((n.kind='milestone' and w.share_progress) or (n.kind='cover' and w.cover_path is not null) or (n.kind='release' and w.share_release_date))))
$$;
create or replace function public.blk_author_read_notices() returns void language sql security definer set search_path='' as $$ update public.blk_author_notifications set read_at=now() where user_id=auth.uid() and read_at is null $$;
create or replace function public.blk_author_save_goals(p_year integer,p_goals jsonb) returns void language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_current();
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 insert into public.blk_author_goals(author_id,year,manuscript_goal,publication_goal,word_goal,words_written,genre_bucket_list) values(aid,p_year,coalesce(nullif(p_goals->>'manuscript_goal','')::integer,0),coalesce(nullif(p_goals->>'publication_goal','')::integer,0),nullif(p_goals->>'word_goal','')::integer,coalesce(nullif(p_goals->>'words_written','')::integer,0),left(coalesce(p_goals->>'genre_bucket_list',''),2000))
 on conflict(author_id,year) do update set manuscript_goal=excluded.manuscript_goal,publication_goal=excluded.publication_goal,word_goal=excluded.word_goal,words_written=excluded.words_written,genre_bucket_list=excluded.genre_bucket_list;
end $$;
create or replace function public.blk_author_annual(p_year integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_current(); published int;
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 select count(distinct "Book_ID") into published from public.books where "Author_ID"=aid and lower("Is_Live")='yes' and left("Release/Expected_Release_Date"::text,4)=p_year::text and ("Release/Expected_Release_Date"::text<=current_date::text);
 return jsonb_build_object('goals',coalesce((select to_jsonb(g) from public.blk_author_goals g where g.author_id=aid and g.year=p_year),'{}'::jsonb),'active',(select count(*) from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null and status<>'Complete'),'completed',(select count(*) from public.blk_author_wips where author_id=aid and extract(year from completed_at)=p_year),'published',published,
 'genres',(select coalesce(jsonb_agg(distinct trim(x)) filter(where trim(x)<>''),'[]'::jsonb) from public.blk_author_wips w cross join lateral regexp_split_to_table(w.genres,',') x where w.author_id=aid and (extract(year from w.created_at)=p_year or extract(year from w.completed_at)=p_year)),
 'wrapped_completed',(select count(*) from public.blk_author_wips where author_id=aid and archived_at is null and visibility='public' and extract(year from completed_at)=p_year),'wrapped_active',(select count(*) from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null and visibility='public' and status<>'Complete'));
end $$;
create or replace function public.blk_author_submit(p_kind text,p_data jsonb,p_wip uuid default null) returns text language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_current(); a public.authors; w public.blk_author_wips; rid text; email text; c text:=nullif(p_data->>'cover_path',''); data jsonb; bid text:=p_data->>'book_id';
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 select * into a from public.authors where "AUTHOR_ID"=aid and lower("APPROVAL")='approved' limit 1;
 email:=coalesce(nullif(a."EMAIL",''),a."EMAIL_ADDRESS");
 rid:=(case p_kind when 'new' then 'BLKBS-' when 'book' then 'BLKBU-' else 'BLKAU-' end)||gen_random_uuid()::text;
 if c is not null and (split_part(c,'/',1)<>'pending' or split_part(c,'/',2)<>'author-shelf' or split_part(c,'/',3)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id=case when p_kind='profile' then 'author-submissions' else 'book-submissions' end and name=c)) then raise exception 'Invalid submission image'; end if;
 if p_wip is not null then
 if p_kind<>'new' then raise exception 'Invalid graduation'; end if;
 select * into w from public.blk_author_wips where id=p_wip and author_id=aid and status='Complete' and archived_at is null and published_at is null for update;
 if not found then raise exception 'Complete your project first'; end if;
 if w.graduation_submission_id is not null and exists(select 1 from public.book_submissions where submission_id=w.graduation_submission_id and submission_status not in ('denied','rejected')) then raise exception 'This project already has a submission'; end if;
 end if;
 if p_kind in ('new','book') then
 if nullif(trim(p_data->>'title'),'') is null then raise exception 'Book title required'; end if;
 data:=jsonb_build_object('title',trim(p_data->>'title'),'description',coalesce(p_data->>'description',''),'release_date',nullif(p_data->>'release_date',''),'series_name',coalesce(p_data->>'series_name',''),'series_number',nullif(p_data->>'series_number','')::integer,'primary_genre',coalesce(p_data->>'primary_genre',''),'sub_genres',coalesce(p_data->'sub_genres','[]'::jsonb),'vibes',coalesce(p_data->'vibes','[]'::jsonb),'spice_level',coalesce(p_data->>'spice_level',''),'age_range',coalesce(p_data->>'age_range',''),'representation',coalesce(p_data->'representation','[]'::jsonb),'available_formats',coalesce(p_data->'available_formats','[]'::jsonb),'retailer_links',coalesce(p_data->'retailer_links','{}'::jsonb),'word_count',nullif(p_data->>'word_count','')::integer,'page_count',nullif(p_data->>'page_count','')::integer,'book_length_label',coalesce(p_data->>'book_length_label',''),'audio',coalesce(p_data->'audio','{}'::jsonb),'kids',coalesce(p_data->'kids','{}'::jsonb),'co_authors',coalesce(p_data->'co_authors','[]'::jsonb));
 if p_kind='new' then
 insert into public.book_submissions(submission_id,account_id,author_id,author_name,email,title,description,release_date,cover_path,primary_genre,sub_genres,vibes,spice_level,age_range,representation,available_formats,retailer_links,word_count,page_count,book_length_label,audio,kids,co_authors,series_name,series_number,submission_status,submission_source)
 values(rid,auth.uid()::text,aid,a."AUTHOR_NAME",email,data->>'title',data->>'description',nullif(data->>'release_date','')::date,c,data->>'primary_genre',data->>'sub_genres',data->>'vibes',data->>'spice_level',data->>'age_range',data->>'representation',data->'available_formats',data->'retailer_links',(data->>'word_count')::integer,(data->>'page_count')::integer,data->>'book_length_label',data->'audio',data->'kids',data->'co_authors',data->>'series_name',(data->>'series_number')::integer,'pending','approved_author_book_form');
 if p_wip is not null then update public.blk_author_wips set graduation_submission_id=rid where id=p_wip; end if;
 else
 if not exists(select 1 from public.books where "Book_ID"=bid and "Author_ID"=aid and lower("Is_Live")='yes') then raise exception 'Book not found'; end if;
 insert into public.book_update_requests(request_id,book_id,author_id,author_name,email,proposed_data,replacement_cover_path,request_status,submission_source) values(rid,bid,aid,a."AUTHOR_NAME",email,data,c,'pending','approved_author_book_form');
 end if;
 elsif p_kind='profile' then
 data:=jsonb_build_object('author_name',coalesce(nullif(trim(p_data->>'author_name'),''),a."AUTHOR_NAME"),'email_address',coalesce(nullif(trim(p_data->>'email_address'),''),email),'genres',case when jsonb_typeof(p_data->'genres')='array' then p_data->'genres' else to_jsonb(array(select trim(g) from regexp_split_to_table(coalesce(p_data->>'genres',''),',') g where trim(g)<>'')) end,'bio',p_data->>'bio','website',p_data->>'website','amazon',p_data->>'amazon','instagram',p_data->>'instagram','facebook',p_data->>'facebook','tiktok',p_data->>'tiktok','goodreads',p_data->>'goodreads','substack',p_data->>'substack','other_socials',p_data->>'other_socials');
 insert into public.author_update_requests(request_id,author_id,author_name,email,proposed_data,replacement_photo_path,request_status,submission_source) values(rid,aid,a."AUTHOR_NAME",email,data,c,'pending','approved_author_book_form');
 else raise exception 'Unknown submission type'; end if;
 return rid;
end $$;
create or replace function public.blk_author_graduation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.submission_status='approved' and old.submission_status is distinct from new.submission_status then update public.blk_author_wips set published_at=coalesce(new.published_at,now()) where graduation_submission_id=new.submission_id and author_id=new.author_id and published_at is null; end if;
 return new;
end $$;
drop trigger if exists blk_author_graduation on public.book_submissions;
create trigger blk_author_graduation after update of submission_status on public.book_submissions for each row execute function public.blk_author_graduation();
-- Explicitly remove default PUBLIC function execution rights; internal trigger helpers are never exposed.
do $$ declare f record; begin
 for f in select p.oid::regprocedure as signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('blk_author_current','blk_author_claim','blk_author_cover_visible','blk_author_public','blk_author_manager','blk_author_save_wip','blk_author_wip_action','blk_author_subscribe','blk_author_emit','blk_author_wip_events','blk_author_notices','blk_author_read_notices','blk_author_save_goals','blk_author_annual','blk_author_submit','blk_author_graduation') loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 if f.proname in ('blk_author_current','blk_author_cover_visible','blk_author_public') then execute format('grant execute on function %s to anon,authenticated',f.signature);
 elsif f.proname not in ('blk_author_emit','blk_author_wip_events','blk_author_graduation') then execute format('grant execute on function %s to authenticated',f.signature); end if;
 end loop;
end $$;
commit;
