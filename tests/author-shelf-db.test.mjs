import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222',reader='33333333-3333-4333-8333-333333333333',unverified='44444444-4444-4444-8444-444444444444';
test('approved association, owner isolation, private and under wraps redaction, upload RLS, notifications, annual goals and approval graduation',async()=>{
const db=new PGlite();
try {
await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,storage to anon,authenticated;
insert into auth.users values ('${alice}','a@tests.invalid',now()),('${bob}','b@tests.invalid',now()),('${reader}','r@tests.invalid',now()),('${unverified}','c@tests.invalid',null);
create table public.authors("AUTHOR_ID" text,"AUTHOR_NAME" text,"APPROVAL" text,"EMAIL" text,"EMAIL_ADDRESS" text,"AUTHORIMAGEPATH" text,"BIO" text,"GENRES" text,"WEBSITE" text,"AMAZON" text,"INSTAGRAM" text,"FACEBOOK" text,"TIKTOK" text,"GOODREADS" text,"SUBSTACK" text,"OTHER_SOCIALS" text);
insert into public.authors("AUTHOR_ID","AUTHOR_NAME","APPROVAL","EMAIL") values ('a','A','Approved','a@tests.invalid'),('b','B','Approved','b@tests.invalid'),('c','C','Approved','c@tests.invalid');
create table public.books("Book_ID" text,"Author_ID" text,"Title" text,"Is_Live" text,"Release/Expected_Release_Date" text);
insert into public.books values('b1','b','B book','Yes','2026-01-01');
create table public.book_submissions(submission_id text primary key,account_id text,author_id text,author_name text,email text,title text,description text,release_date date,cover_path text,primary_genre text,sub_genres text,vibes text,spice_level text,age_range text,representation text,available_formats jsonb,retailer_links jsonb,word_count integer,page_count integer,book_length_label text,audio jsonb,kids jsonb,co_authors jsonb,series_name text,series_number integer,submission_status text,submission_source text,admin_notes text,created_at timestamptz default now(),published_at timestamptz);
create table public.book_update_requests(request_id text primary key,book_id text,author_id text,author_name text,email text,proposed_data jsonb,replacement_cover_path text,request_status text,submission_source text,reviewer_notes text,created_at timestamptz default now());
create table public.author_update_requests(request_id text primary key,author_id text,author_name text,email text,proposed_data jsonb,replacement_photo_path text,request_status text,submission_source text,reviewer_notes text,created_at timestamptz default now());
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,primary key(bucket_id,name)); alter table storage.objects enable row level security; grant select,insert,update,delete on storage.objects to anon,authenticated;
create policy broad_existing_access on storage.objects for all to anon,authenticated using(true) with check(true);
`);
const sql=readFileSync(new URL('../supabase/author-shelf.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
async function login(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(id?'set role authenticated':'set role anon');}
async function call(name,args=[]){return (await db.query('select public.blk_author_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as r',args)).rows[0].r;}
const draft={title:'Hidden title',visibility:'private',status:'Drafting',progress:10,genres:'Romance',word_count:11,word_goal:100,share_progress:true,share_word_count:true,share_release_date:true,release_date:'2026-12-31'};
await login(unverified);assert.equal(await call('claim'),null);
await login(reader);assert.equal(await call('claim'),null);await assert.rejects(call('save_wip',[draft]));
await login(alice);assert.equal(await call('claim'),'a');let id=await call('save_wip',[draft]);assert.equal((await call('manager')).wips[0].title,'Hidden title');
const cover=alice+'/test.jpg';await db.query("insert into storage.objects values('blk-author-wip-covers',$1)",[cover]);await call('save_wip',[{...draft,id,cover_path:cover}]);
await login();assert.equal((await call('public',['a'])).wips.length,0);assert.equal((await db.query("select * from storage.objects where bucket_id='blk-author-wip-covers'")).rows.length,0);await assert.rejects(db.query('select * from public.blk_author_wips'));
await login(bob);assert.equal(await call('claim'),'b');await assert.rejects(call('save_wip',[{...draft,id}]),/not found/i);await assert.rejects(call('wip_action',[id,'remove']));await assert.rejects(call('subscribe',[id,true]));await assert.rejects(db.query("insert into storage.objects values('blk-author-wip-covers',$1)",[alice+'/bad.jpg']));
await login(alice);await call('save_wip',[{...draft,id,cover_path:cover,visibility:'under_wraps'}]);
await login(reader);const secret=(await call('public',['a'])).wips[0];assert.equal(secret.title,'Secret Project');for(const k of ['cover_path','genres','tropes','release_date','progress','word_count','word_goal','status'])assert.equal(secret[k],null);await call('subscribe',[id,true]);
await login(alice);await call('save_wip',[{...draft,id,cover_path:cover,visibility:'public',progress:55}]);await call('save_goals',[2026,{manuscript_goal:2,publication_goal:1,word_goal:1000,words_written:123,genre_bucket_list:'Mystery'}]);assert.equal((await call('annual',[2026])).goals.words_written,123);
await login(reader);let notices=await call('notices');assert.equal(notices.filter(n=>n.kind==='milestone').length,2);assert.ok(notices.some(n=>n.kind==='cover'));assert.ok(notices.some(n=>n.kind==='release'));assert.equal((await db.query("select * from storage.objects where bucket_id='blk-author-wip-covers'")).rows.length,1);await call('read_notices');assert.ok((await call('notices')).every(n=>n.read_at));
await login(alice);await call('save_wip',[{...draft,id,cover_path:cover,visibility:'public',progress:60,share_progress:false,share_word_count:false,share_release_date:false}]);
await login(reader);const hidden=(await call('public',['a'])).wips[0];assert.equal(hidden.progress,null);assert.equal(hidden.word_count,null);assert.equal(hidden.release_date,null);assert.ok(!(await call('notices')).some(n=>n.kind==='milestone'||n.kind==='release'));
await login(alice);let privateId=await call('save_wip',[{...draft,title:'Private finished',status:'Complete'}]);await call('save_wip',[{...draft,id,cover_path:cover,visibility:'public',status:'Complete'}]);const year=new Date().getFullYear();const annual=await call('annual',[year]);assert.equal(annual.completed,2);assert.equal(annual.wrapped_completed,1);
await assert.rejects(call('submit',['book',{book_id:'b1',title:'Stolen'},null]),/not found/i);const req=await call('submit',['new',{title:'Final book',available_formats:['Ebook'],vibes:['Vibe'],sub_genres:['Dark'],representation:[]},id]);await assert.rejects(call('submit',['new',{title:'Duplicate'},id]),/already/i);await call('submit',['profile',{author_name:'A2'},null]);assert.equal((await call('manager')).submissions.length,2);
await db.exec('reset role');await db.query("update public.book_submissions set submission_status='approved' where submission_id=$1",[req]);await login(reader);assert.equal((await call('public',['a'])).wips.length,0);assert.ok((await call('notices')).some(n=>n.kind==='publication'));
await login(alice);await call('wip_action',[privateId,'remove']);assert.ok(!(await call('manager')).wips.some(w=>w.id===privateId));
} finally {await db.close();}
});
