begin;
alter table public.blk_author_appearance add column if not exists tagline text not null default '' check (char_length(tagline)<=120 and tagline !~ '[[:cntrl:]]');
create or replace function public.blk_author_get_tagline(p_author text) returns text language sql stable security definer set search_path='' as $$
 select coalesce(t.tagline,'') from public.authors a left join public.blk_author_appearance t on t.author_id=a."AUTHOR_ID" where a."AUTHOR_ID"=p_author and lower(a."APPROVAL")='approved' limit 1
$$;
create or replace function public.blk_author_save_tagline(p_author text,p_tagline text) returns text language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); clean text:=trim(p_tagline);
begin
 if clean is null or char_length(clean)>120 or clean ~ '[[:cntrl:]]' then raise exception 'Tagline must be a single line of up to 120 characters'; end if;
 insert into public.blk_author_appearance(author_id,tagline,updated_at) values(aid,clean,now()) on conflict(author_id) do update set tagline=excluded.tagline,updated_at=now();
 return clean;
end $$;
revoke all on function public.blk_author_get_tagline(text),public.blk_author_save_tagline(text,text) from public,anon,authenticated;
grant execute on function public.blk_author_get_tagline(text) to anon,authenticated;
grant execute on function public.blk_author_save_tagline(text,text) to authenticated;
commit;
notify pgrst, 'reload schema';
