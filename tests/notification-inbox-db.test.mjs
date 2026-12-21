import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222';
test('inbox combines sources; read and dismissal are account scoped, persistent and not destructive',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;
 create table public.test_drafts(user_id uuid,notice jsonb);
 create function public.blk_author_notices() returns jsonb language sql stable security definer as $$select coalesce(jsonb_agg(notice),'[]'::jsonb) from public.test_drafts where user_id=auth.uid()$$;
 create table public.blk_shelf_cousins(reader_id uuid,cousin_id uuid,created_at timestamptz,accepted bool);
 create table public.blk_shelf_spaces(user_id uuid,handle text,visibility text);
 create table public.test_care(user_id uuid,day date);
 create function public.blk_shelfling_due(p_user uuid,p_day date) returns bool language sql stable as $$select exists(select 1 from public.test_care where user_id=p_user and day=p_day)$$;
 create table public.public_library_books("Book_ID" text,"Author_ID" text,"Title" text,"Author_Name" text,"Release/Expected_Release_Date" text);
 create table public.blk_shelf_reader_favorite_authors(user_id uuid,author_id text,created_at timestamptz);
 create table public.blk_shelf_reader_shelves(user_id uuid,book_id text);
 create table public.blk_shelf_reader_dismissed_releases(user_id uuid,book_id text);
 create table public.blk_author_accounts(user_id uuid,author_id text);
 create table public.authors("AUTHOR_ID" text,"APPROVAL" text);
 create table public.book_submissions(submission_id text,author_id text,title text,submission_status text,created_at timestamptz);
 create table public.book_update_requests(request_id text,author_id text,proposed_data jsonb,request_status text,created_at timestamptz);
 create table public.author_update_requests(request_id text,author_id text,author_name text,request_status text,created_at timestamptz);
 insert into public.test_drafts values ('${a}','{"id":"draft-a","author":"A","title":"Public draft","kind":"milestone","milestone":25,"created_at":"2026-12-01T12:00:00Z","author_id":"author-a"}'),('${b}','{"id":"draft-b","author":"B","title":"Another draft","kind":"cover","created_at":"2026-12-01T12:00:00Z"}');
 insert into public.blk_shelf_spaces values ('${a}','alice','private'),('${b}','bob','private');
 insert into public.blk_shelf_cousins values ('${b}','${a}',now(),false);
 insert into public.test_care values ('${a}',current_date);
 insert into public.public_library_books values ('book-a','author-a','Upcoming book','A',(current_date+5)::text);
 insert into public.blk_shelf_reader_favorite_authors values ('${a}','author-a',now());
 insert into public.blk_author_accounts values ('${a}','author-a');
 insert into public.authors values ('author-a','Approved');
 insert into public.book_submissions values ('submission-a','author-a','My submission','pending',now());
 `);
 const migration=readFileSync(new URL('../supabase/notification-inbox.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 async function login(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(id?'set role authenticated':'set role anon');}
 async function list(){return (await db.query('select public.blk_notification_inbox(current_date) as r')).rows[0].r}
 async function update(ids,dismiss){return db.query('select public.blk_notification_update(current_date,$1,$2)',[ids,dismiss])}
 await login(a);
 let rows=await list();assert.deepEqual(new Set(rows.map(n=>n.category)),new Set(['draft','krew','feeding','release','submission']));
 assert.ok(rows.every(n=>!n.read_at));assert.ok(!rows.some(n=>n.title.includes('Another')));
 const draft=rows.find(n=>n.category==='draft');
 await update([draft.id],false);assert.ok((await list()).find(n=>n.id===draft.id).read_at);
 await update([draft.id],true);assert.ok(!(await list()).some(n=>n.id===draft.id));
 await assert.rejects(db.query('select * from public.blk_notification_inbox_state'));
 await update(['draft:draft-b'],true);
 await login(b);assert.equal((await list()).find(n=>n.id==='draft:draft-b').read_at,null);
 await login(a);rows=await list();await update(rows.map(n=>n.id),true);assert.equal((await list()).length,0);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int as n from public.blk_shelf_cousins')).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int as n from public.test_drafts')).rows[0].n,2);
 assert.equal((await db.query('select count(*)::int as n from public.test_care')).rows[0].n,1);
 await db.exec("update public.book_submissions set submission_status='approved'");
 await login(a);assert.deepEqual((await list()).map(n=>n.message),['New book · approved']);
 await login();await assert.rejects(list());await assert.rejects(update(['draft:draft-a'],true));
 } finally {await db.close();}
});
