-- Add multiple approved author profiles to a reader login without changing existing links.
-- Apply AFTER author-shelf.sql, author-email-link.sql, and draft-notifications.sql.
begin;
-- Keep author_id independently unique; replace the user-only PK with a composite PK.
-- An existing single-author login retains its same row and linked_at.
do $$ begin
 if exists(select 1 from pg_constraint c where c.conrelid='public.blk_author_accounts'::regclass and c.contype='p' and cardinality(c.conkey)=1) then
  alter table public.blk_author_accounts drop constraint blk_author_accounts_pkey;
  alter table public.blk_author_accounts add constraint blk_author_accounts_pkey primary key(user_id,author_id);
 end if;
end $$;
-- A legacy client still sees the first valid link, never an arbitrary or unapproved profile.
create or replace function public.blk_author_current() returns text language sql stable security definer set search_path='' as $$
 select l.author_id from public.blk_author_accounts l where l.user_id=auth.uid()
 and exists(select 1 from public.authors a where a."AUTHOR_ID"=l.author_id and lower(a."APPROVAL")='approved')
 order by l.linked_at,l.author_id limit 1
$$;
-- No untrusted client can read association rows or enumerate somebody else's pen names.
create or replace function public.blk_author_profiles() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',l.author_id,'name',a."AUTHOR_NAME",'image',a."AUTHORIMAGEPATH") order by l.linked_at,l.author_id),'[]'::jsonb)
 from public.blk_author_accounts l join public.authors a on a."AUTHOR_ID"=l.author_id
 where l.user_id=auth.uid() and lower(a."APPROVAL")='approved'
$$;
-- Every managing RPC is scoped per request, rather than a shared mutable active profile.
-- This prevents two tabs or a delayed request from writing to the wrong pen name.
create or replace function public.blk_author_require_profile(p_author text) returns text language plpgsql stable security definer set search_path='' as $$
begin
 if p_author is null or not exists(select 1 from public.blk_author_accounts l join public.authors a on a."AUTHOR_ID"=l.author_id where l.user_id=auth.uid() and l.author_id=p_author and lower(a."APPROVAL")='approved') then
  raise exception 'Approved author profile required';
 end if;
 return p_author;
end $$;
create or replace function public.blk_author_manager_for(p_author text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); result jsonb;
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
create or replace function public.blk_author_save_wip_for(p_author text,p_wip jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); wid uuid:=nullif(p_wip->>'id','')::uuid; c text:=nullif(p_wip->>'cover_path',''); oldrow public.blk_author_wips;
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
create or replace function public.blk_author_wip_action_for(p_author text,p_id uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); w public.blk_author_wips; other public.blk_author_wips;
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
create or replace function public.blk_author_save_goals_for(p_author text,p_year integer,p_goals jsonb) returns void language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 insert into public.blk_author_goals(author_id,year,manuscript_goal,publication_goal,word_goal,words_written,genre_bucket_list) values(aid,p_year,coalesce(nullif(p_goals->>'manuscript_goal','')::integer,0),coalesce(nullif(p_goals->>'publication_goal','')::integer,0),nullif(p_goals->>'word_goal','')::integer,coalesce(nullif(p_goals->>'words_written','')::integer,0),left(coalesce(p_goals->>'genre_bucket_list',''),2000))
 on conflict(author_id,year) do update set manuscript_goal=excluded.manuscript_goal,publication_goal=excluded.publication_goal,word_goal=excluded.word_goal,words_written=excluded.words_written,genre_bucket_list=excluded.genre_bucket_list;
end $$;
create or replace function public.blk_author_annual_for(p_author text,p_year integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); published int;
begin
 if aid is null then raise exception 'Approved author account required'; end if;
 select count(distinct "Book_ID") into published from public.books where "Author_ID"=aid and lower("Is_Live")='yes' and left("Release/Expected_Release_Date"::text,4)=p_year::text and ("Release/Expected_Release_Date"::text<=current_date::text);
 return jsonb_build_object('goals',coalesce((select to_jsonb(g) from public.blk_author_goals g where g.author_id=aid and g.year=p_year),'{}'::jsonb),'active',(select count(*) from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null and status<>'Complete'),'completed',(select count(*) from public.blk_author_wips where author_id=aid and extract(year from completed_at)=p_year),'published',published,
 'genres',(select coalesce(jsonb_agg(distinct trim(x)) filter(where trim(x)<>''),'[]'::jsonb) from public.blk_author_wips w cross join lateral regexp_split_to_table(w.genres,',') x where w.author_id=aid and (extract(year from w.created_at)=p_year or extract(year from w.completed_at)=p_year)),
 'wrapped_completed',(select count(*) from public.blk_author_wips where author_id=aid and archived_at is null and visibility='public' and extract(year from completed_at)=p_year),'wrapped_active',(select count(*) from public.blk_author_wips where author_id=aid and archived_at is null and published_at is null and visibility='public' and status<>'Complete'));
end $$;
create or replace function public.blk_author_submit_for(p_author text,p_kind text,p_data jsonb,p_wip uuid default null) returns text language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); a public.authors; w public.blk_author_wips; rid text; email text; c text:=nullif(p_data->>'cover_path',''); data jsonb; bid text:=p_data->>'book_id';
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
create or replace function public.blk_author_email_begin_for(p_reader uuid,p_email text,p_id uuid,p_hash text,p_author text)
returns text language plpgsql security definer set search_path='' as $$
declare addr text:=lower(trim(p_email)); aid text; matches int;
begin
 if not exists(select 1 from auth.users where id=p_reader and email_confirmed_at is not null) then return 'unauthenticated'; end if;
 if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then return 'invalid'; end if;
 perform pg_advisory_xact_lock(hashtext('author-email-reader:'||p_reader::text));
 perform pg_advisory_xact_lock(hashtext('author-email-address:'||addr));
 if p_author is null or length(p_author)>300 then return 'invalid'; end if;
 if exists(select 1 from public.blk_author_email_challenges where (reader_id=p_reader or email=addr) and created_at>now()-interval '60 seconds')
 or (select count(*) from public.blk_author_email_challenges where reader_id=p_reader and created_at>now()-interval '1 hour')>=3
 or (select count(*) from public.blk_author_email_challenges where email=addr and created_at>now()-interval '1 hour')>=3 then return 'rate_limited'; end if;
 select count(*),min(a."AUTHOR_ID") into matches,aid from public.authors a
 where lower(a."APPROVAL")='approved' and a."AUTHOR_ID"=p_author and nullif(trim(a."AUTHOR_ID"),'') is not null
 and lower(trim(coalesce(nullif(trim(a."EMAIL"),''),a."EMAIL_ADDRESS")))=addr;
 if matches<>1 then aid:=null; end if;
 update public.blk_author_email_challenges set consumed_at=now() where reader_id=p_reader and consumed_at is null;
 insert into public.blk_author_email_challenges(id,reader_id,email,author_id,code_hash) values(p_id,p_reader,addr,aid,p_hash);
 -- Short retention for verification metadata. Rate-limit history remains for 24 hours.
 delete from public.blk_author_email_challenges where expires_at<now()-interval '24 hours';
 return case when aid is null then 'not_eligible' else 'send' end;
end $$;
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
 select count(*),min(a."AUTHOR_ID") into matches,aid from public.authors a
 where lower(a."APPROVAL")='approved' and a."AUTHOR_ID"=c.author_id and nullif(trim(a."AUTHOR_ID"),'') is not null
 and lower(trim(coalesce(nullif(trim(a."EMAIL"),''),a."EMAIL_ADDRESS")))=c.email;
 if matches<>1 or aid is distinct from c.author_id then return 'unavailable'; end if;
 lock table public.blk_author_accounts in share row exclusive mode;
 if exists(select 1 from public.blk_author_accounts where user_id=p_reader and author_id=aid) then return 'linked'; end if;
 select user_id into prior from public.blk_author_accounts where author_id=aid;
 if prior is not null then return 'review_required'; end if;
 insert into public.blk_author_accounts(user_id,author_id) values(p_reader,aid);
 return 'linked';
end $$;
-- Revoke default PUBLIC execution and keep internal entitlement checks server-side.
revoke all on function public.blk_author_profiles(),public.blk_author_require_profile(text),public.blk_author_email_begin_for(uuid,text,uuid,text,text),public.blk_author_email_verify(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.blk_author_profiles() to authenticated;
grant execute on function public.blk_author_email_begin_for(uuid,text,uuid,text,text),public.blk_author_email_verify(uuid,uuid,text) to service_role;
revoke all on function public.blk_author_manager_for(text) from public,anon,authenticated;
grant execute on function public.blk_author_manager_for(text) to authenticated;
revoke all on function public.blk_author_save_wip_for(text,jsonb) from public,anon,authenticated;
grant execute on function public.blk_author_save_wip_for(text,jsonb) to authenticated;
revoke all on function public.blk_author_wip_action_for(text,uuid,text) from public,anon,authenticated;
grant execute on function public.blk_author_wip_action_for(text,uuid,text) to authenticated;
revoke all on function public.blk_author_save_goals_for(text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.blk_author_save_goals_for(text,integer,jsonb) to authenticated;
revoke all on function public.blk_author_annual_for(text,integer) from public,anon,authenticated;
grant execute on function public.blk_author_annual_for(text,integer) to authenticated;
revoke all on function public.blk_author_submit_for(text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.blk_author_submit_for(text,text,jsonb,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
