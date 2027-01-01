-- Author-curated reading guides. Apply after author-multiple-profiles.sql.
begin;
create table if not exists public.blk_author_reading_orders (
 id uuid primary key default gen_random_uuid(),
 author_id text not null,
 title text not null check (length(trim(title)) between 1 and 100),
 note text not null default '' check (length(note)<=1000),
 is_public boolean not null default false,
 items jsonb not null default '[]'::jsonb check (jsonb_typeof(items)='array' and jsonb_array_length(items)<=100),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 archived_at timestamptz
);
create index if not exists blk_author_reading_orders_author_idx on public.blk_author_reading_orders(author_id,created_at) where archived_at is null;
alter table public.blk_author_reading_orders enable row level security;
revoke all on table public.blk_author_reading_orders from public,anon,authenticated;

create or replace function public.blk_reading_orders_manage(p_author text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'note',r.note,'is_public',r.is_public,'items',r.items) order by r.created_at,r.id)
 from public.blk_author_reading_orders r where r.author_id=aid and r.archived_at is null),'[]'::jsonb);
end $$;

create or replace function public.blk_reading_orders_save(p_author text,p_id uuid,p_title text,p_note text,p_public boolean,p_items jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author); rid uuid; clean jsonb;
begin
 if p_title is null or length(trim(p_title)) not between 1 and 100 then raise exception 'Enter a reading order name (1–100 characters).'; end if;
 if length(coalesce(p_note,''))>1000 then raise exception 'The reading order note is too long.'; end if;
 if p_public is null or p_items is null or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Invalid reading order.'; end if;
 if jsonb_array_length(p_items)>100 or (p_public and jsonb_array_length(p_items)=0) then raise exception 'Publish a reading order with 1–100 books.'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) e
 where jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'bookId') is distinct from 'string'
 or length(e->>'bookId') not between 1 and 200 or length(coalesce(e->>'note',''))>400
 or (e ? 'optional' and jsonb_typeof(e->'optional') is distinct from 'boolean')
 or (e ? 'note' and jsonb_typeof(e->'note') is distinct from 'string')
 or not exists(select 1 from public.public_books b where b."Book_ID"::text=e->>'bookId' and b."Author_ID"::text=aid and b."Is_Live"='Yes'))
 then raise exception 'Choose live books from your own author catalog and shorten any long notes.'; end if;
 if (select count(distinct e->>'bookId') from jsonb_array_elements(p_items) e)<>jsonb_array_length(p_items) then raise exception 'Each book can appear only once in a reading order.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('bookId',e->>'bookId','note',trim(coalesce(e->>'note','')),'optional',coalesce((e->>'optional')::boolean,false)) order by ord),'[]'::jsonb) into clean
 from jsonb_array_elements(p_items) with ordinality as x(e,ord);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('blk_reading_orders:'||aid,0));
 if p_id is null then
  if (select count(*) from public.blk_author_reading_orders where author_id=aid and archived_at is null)>=20 then raise exception 'You can create up to 20 reading orders.'; end if;
  insert into public.blk_author_reading_orders(author_id,title,note,is_public,items)
  values(aid,trim(p_title),trim(coalesce(p_note,'')),p_public,clean) returning id into rid;
 else
  update public.blk_author_reading_orders set title=trim(p_title),note=trim(coalesce(p_note,'')),is_public=p_public,items=clean,updated_at=now()
  where id=p_id and author_id=aid and archived_at is null returning id into rid;
  if rid is null then raise exception 'Reading order not found.'; end if;
 end if;
 return rid;
end $$;

create or replace function public.blk_reading_orders_archive(p_author text,p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare aid text:=public.blk_author_require_profile(p_author);
begin
 update public.blk_author_reading_orders set archived_at=now(),is_public=false,updated_at=now() where author_id=aid and id=p_id and archived_at is null;
 if not found then raise exception 'Reading order not found.'; end if;
end $$;

create or replace function public.blk_reading_orders_public(p_author text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'note',r.note,'items',visible.items) order by r.created_at,r.id),'[]'::jsonb)
 from public.blk_author_reading_orders r
 cross join lateral (
  select jsonb_agg(jsonb_build_object('bookId',e->>'bookId','title',b."Title",'coverPath',b."CoverImagePath",'note',e->>'note','optional',coalesce((e->>'optional')::boolean,false)) order by ord) items
  from jsonb_array_elements(r.items) with ordinality x(e,ord)
  join lateral (select pb."Title",pb."CoverImagePath" from public.public_books pb where pb."Book_ID"::text=e->>'bookId' and pb."Author_ID"::text=r.author_id and pb."Is_Live"='Yes' limit 1) b on true
 ) visible
 where r.author_id=p_author and r.archived_at is null and r.is_public and visible.items is not null
 and exists(select 1 from public.authors a where a."AUTHOR_ID"=r.author_id and lower(a."APPROVAL")='approved')
$$;
revoke all on function public.blk_reading_orders_manage(text),public.blk_reading_orders_save(text,uuid,text,text,boolean,jsonb),public.blk_reading_orders_archive(text,uuid),public.blk_reading_orders_public(text) from public,anon,authenticated;
grant execute on function public.blk_reading_orders_manage(text),public.blk_reading_orders_save(text,uuid,text,text,boolean,jsonb),public.blk_reading_orders_archive(text,uuid) to authenticated;
grant execute on function public.blk_reading_orders_public(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
