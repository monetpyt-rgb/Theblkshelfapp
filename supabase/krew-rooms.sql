-- Additive, preview-tested migration. Apply after shelf-social.sql, only after approval.
begin;
create table if not exists public.blk_krew_moods (
  user_id uuid primary key references public.blk_shelf_spaces(user_id) on delete cascade,
  mood text not null check (char_length(mood) between 1 and 64 and mood !~ '[[:cntrl:]]'),
  expires_at timestamptz
);
create table if not exists public.blk_krew_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.blk_shelf_spaces(user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  book_id text not null check (char_length(book_id) between 1 and 160),
  cover text not null default 'Espresso' check (cover in ('Espresso','Rosewood','Emerald','Lavender') or (length(cover)<=100000 and cover ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$')),
  deadline date,
  created_at timestamptz not null default now()
);
create table if not exists public.blk_krew_room_members (
  room_id uuid references public.blk_krew_rooms(id) on delete cascade,
  user_id uuid references public.blk_shelf_spaces(user_id) on delete cascade,
  accepted boolean not null default false,
  progress integer not null default 0 check (progress between 0 and 100),
  chapter integer not null default 0 check (chapter between 0 and 999),
  primary key(room_id,user_id)
);
create table if not exists public.blk_krew_room_posts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.blk_krew_rooms(id) on delete cascade,
  user_id uuid not null references public.blk_shelf_spaces(user_id) on delete cascade,
  chapter integer not null check (chapter between 0 and 999),
  body text not null check (char_length(body) between 1 and 1500),
  created_at timestamptz not null default now()
);
create table if not exists public.blk_krew_room_choices (
  room_id uuid references public.blk_krew_rooms(id) on delete cascade,
  book_id text not null,
  primary key(room_id,book_id)
);
create table if not exists public.blk_krew_room_votes (
  room_id uuid references public.blk_krew_rooms(id) on delete cascade,
  user_id uuid references public.blk_shelf_spaces(user_id) on delete cascade,
  book_id text not null,
  primary key(room_id,user_id),
  foreign key(room_id,book_id) references public.blk_krew_room_choices(room_id,book_id) on delete cascade,
  foreign key(room_id,user_id) references public.blk_krew_room_members(room_id,user_id) on delete cascade
);
create index if not exists blk_krew_member_lookup on public.blk_krew_room_members(user_id,accepted);
create index if not exists blk_krew_posts_lookup on public.blk_krew_room_posts(room_id,chapter,created_at);
alter table public.blk_krew_moods enable row level security;
alter table public.blk_krew_rooms enable row level security;
alter table public.blk_krew_room_members enable row level security;
alter table public.blk_krew_room_posts enable row level security;
alter table public.blk_krew_room_choices enable row level security;
alter table public.blk_krew_room_votes enable row level security;
revoke all on public.blk_krew_moods,public.blk_krew_rooms,public.blk_krew_room_members,public.blk_krew_room_posts,public.blk_krew_room_choices,public.blk_krew_room_votes from public,anon,authenticated;

create or replace function public.blk_krew_mood(p_handle text, p_action text, p_mood text, p_day boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); target uuid;
begin
 if uid is null then return null; end if;
 if p_action='set' then
   if not exists(select 1 from public.blk_shelf_spaces where user_id=uid) then return jsonb_build_object('error','Create My Shelf first.'); end if;
   if p_mood is null or length(trim(p_mood))>64 or p_mood ~ '[[:cntrl:]]' then return jsonb_build_object('error','Choose a status up to 64 characters.'); end if;
   if trim(p_mood)='' then delete from public.blk_krew_moods where user_id=uid;
   else insert into public.blk_krew_moods(user_id,mood,expires_at) values(uid,trim(p_mood),case when p_day then now()+interval '24 hours' else null end)
    on conflict(user_id) do update set mood=excluded.mood,expires_at=excluded.expires_at;
   end if;
   target:=uid;
 elsif p_action='get' then
   if p_handle is null then target:=uid;
   else select s.user_id into target from public.blk_shelf_spaces s where s.handle=p_handle and
     (s.user_id=uid or (s.visibility<>'link' and exists(select 1 from public.blk_shelf_cousins c where c.reader_id=uid and c.cousin_id=s.user_id and c.accepted)));
   end if;
 else return null;
 end if;
 return (select jsonb_build_object('text',mood,'expiresAt',expires_at) from public.blk_krew_moods where user_id=target and (expires_at is null or expires_at>now()));
end $$;

-- Single scoped RPC: identity derives exclusively from auth.uid(). Pending
-- invitees receive only the room title, book and host, not discussions.
create or replace function public.blk_krew_rooms_action(p_action text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); rid uuid; r public.blk_krew_rooms%rowtype; m public.blk_krew_room_members%rowtype; target uuid; ch integer; pct integer; bid text; opts jsonb; err jsonb:=jsonb_build_object('error','Room unavailable.'); 
begin
 if uid is null or not exists(select 1 from public.blk_shelf_spaces where user_id=uid) then return err; end if;
 if p_action='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',rr.id,'name',rr.name,'bookId',rr.book_id,'cover',rr.cover,'deadline',rr.deadline,'host',s.handle,'accepted',mmine.accepted,'owner',rr.owner_id=uid,
   'members',case when mmine.accepted then (select count(*) from public.blk_krew_room_members mm where mm.room_id=rr.id and mm.accepted) else null end) order by rr.created_at desc)
   from public.blk_krew_rooms rr join public.blk_krew_room_members mmine on mmine.room_id=rr.id and mmine.user_id=uid join public.blk_shelf_spaces s on s.user_id=rr.owner_id),'[]'::jsonb);
 end if;
 if p_action='create' then
  if (select count(*) from public.blk_krew_room_members where user_id=uid)>=30 then return jsonb_build_object('error','You can join up to 30 rooms.'); end if;
  bid:=p_args->>'bookId';
  if not exists(select 1 from public.public_library_books where "Book_ID"::text=bid) then return jsonb_build_object('error','Choose a book from the catalog.'); end if;
  insert into public.blk_krew_rooms(owner_id,name,book_id,cover,deadline) values(uid,trim(p_args->>'name'),bid,coalesce(p_args->>'cover','Espresso'),nullif(p_args->>'deadline','')::date) returning id into rid;
  insert into public.blk_krew_room_members(room_id,user_id,accepted) values(rid,uid,true);
  return jsonb_build_object('id',rid);
 end if;
 rid:=(p_args->>'id')::uuid;
 select * into r from public.blk_krew_rooms where id=rid for update;
 select * into m from public.blk_krew_room_members where room_id=rid and user_id=uid;
 if r.id is null or m.user_id is null then return err; end if;
 if p_action='accept' then update public.blk_krew_room_members set accepted=true where room_id=rid and user_id=uid; return jsonb_build_object('ok',true); end if;
 if p_action='leave' then
   if r.owner_id=uid then return jsonb_build_object('error','The host cannot leave their own room.'); end if;
   delete from public.blk_krew_room_members where room_id=rid and user_id=uid; return jsonb_build_object('ok',true);
 end if;
 if not m.accepted then return err; end if;
 if p_action='invite' then
   if r.owner_id<>uid then return err; end if;
   select s.user_id into target from public.blk_shelf_spaces s join public.blk_shelf_cousins k on k.reader_id=uid and k.cousin_id=s.user_id and k.accepted where s.handle=p_args->>'handle' and s.visibility<>'link';
   if target is null or target=uid then return jsonb_build_object('error','Invite an accepted Krew member.'); end if;
   if (select count(*) from public.blk_krew_room_members where room_id=rid)>=30 or (select count(*) from public.blk_krew_room_members where user_id=target)>=30 then return jsonb_build_object('error','Room or invite limit reached.'); end if;
   insert into public.blk_krew_room_members(room_id,user_id) values(rid,target) on conflict do nothing; return jsonb_build_object('ok',true);
 elsif p_action='progress' then
   pct:=(p_args->>'progress')::int; ch:=(p_args->>'chapter')::int;
   update public.blk_krew_room_members set progress=pct,chapter=ch where room_id=rid and user_id=uid;
   return jsonb_build_object('ok',true);
 elsif p_action='post' then
   ch:=(p_args->>'chapter')::int;
   if ch is null or ch<0 or ch>m.chapter then return jsonb_build_object('error','Reach this chapter before posting.'); end if;
   insert into public.blk_krew_room_posts(room_id,user_id,chapter,body) values(rid,uid,ch,trim(p_args->>'text'));
   return jsonb_build_object('ok',true);
 elsif p_action='poll' then
   if r.owner_id<>uid then return err; end if;
   opts:=p_args->'books';
   if jsonb_typeof(opts) is distinct from 'array' or jsonb_array_length(opts) not between 2 and 5 or (select count(distinct x) from jsonb_array_elements_text(opts) x)<>jsonb_array_length(opts)
     or exists(select 1 from jsonb_array_elements_text(opts) x where not exists(select 1 from public.public_library_books b where b."Book_ID"::text=x)) then return jsonb_build_object('error','Choose 2–5 different catalog books.'); end if;
   if exists(select 1 from public.blk_krew_room_choices where room_id=rid) then return jsonb_build_object('error','A poll is already open.'); end if;
   insert into public.blk_krew_room_choices(room_id,book_id) select rid,x from jsonb_array_elements_text(opts) x; return jsonb_build_object('ok',true);
 elsif p_action='vote' then
   bid:=p_args->>'bookId';
   if not exists(select 1 from public.blk_krew_room_choices where room_id=rid and book_id=bid) then return err; end if;
   insert into public.blk_krew_room_votes(room_id,user_id,book_id) values(rid,uid,bid) on conflict(room_id,user_id) do update set book_id=excluded.book_id; return jsonb_build_object('ok',true);
 elsif p_action='detail' then
   ch:=coalesce((p_args->>'chapter')::int,0);
   return jsonb_build_object('id',rid,'name',r.name,'bookId',r.book_id,'cover',r.cover,'deadline',r.deadline,'owner',r.owner_id=uid,
     'progress',m.progress,'chapter',m.chapter,'members',coalesce((select jsonb_agg(jsonb_build_object('handle',s.handle,'name',s.card->>'name','accepted',mm.accepted,'progress',case when mm.accepted then mm.progress end) order by mm.accepted desc,s.handle) from public.blk_krew_room_members mm join public.blk_shelf_spaces s on s.user_id=mm.user_id where mm.room_id=rid and (mm.accepted or r.owner_id=uid)),'[]'::jsonb),
     'posts',case when ch>=0 and ch<=m.chapter then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'handle',s.handle,'text',p.body,'createdAt',p.created_at) order by p.created_at) from (select * from public.blk_krew_room_posts where room_id=rid and chapter=ch order by created_at desc limit 100) p join public.blk_shelf_spaces s on s.user_id=p.user_id),'[]'::jsonb) else '[]'::jsonb end,
     'locked',ch<0 or ch>m.chapter,
     'choices',coalesce((select jsonb_agg(jsonb_build_object('bookId',c.book_id,'votes',(select count(*) from public.blk_krew_room_votes v where v.room_id=rid and v.book_id=c.book_id),'mine',exists(select 1 from public.blk_krew_room_votes v where v.room_id=rid and v.user_id=uid and v.book_id=c.book_id)) order by c.book_id) from public.blk_krew_room_choices c where c.room_id=rid),'[]'::jsonb));
 end if;
 return err;
exception when invalid_text_representation or check_violation or not_null_violation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then return jsonb_build_object('error','Check your room details and try again.');
end $$;
revoke all on function public.blk_krew_mood(text,text,text,boolean),public.blk_krew_rooms_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.blk_krew_mood(text,text,text,boolean),public.blk_krew_rooms_action(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
