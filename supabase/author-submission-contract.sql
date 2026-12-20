-- Deploy after the Author Shelf and multiple-pen-name migrations.
-- Normalize author update proposed_data.genres to the JSON array used by the original form.
begin;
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
commit;
