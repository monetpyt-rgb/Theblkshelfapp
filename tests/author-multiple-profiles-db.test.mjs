import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222',reader='33333333-3333-4333-8333-333333333333',unverified='44444444-4444-4444-8444-444444444444';
test('multiple verified pen names retain account data and isolate all author operations',async()=>{
const db=new PGlite();
try {
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema storage;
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

const read=name=>readFileSync(new URL('../supabase/'+name,import.meta.url),'utf8');
await db.exec(read('author-shelf.sql'));await db.exec(read('author-email-link.sql'));await db.exec(read('draft-notifications.sql'));
async function login(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(id?'set role authenticated':'set role anon');}
async function call(name,args=[]){return (await db.query('select public.blk_author_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as r',args)).rows[0].r;}
async function admin(){await db.exec('reset role');}
const draft={title:'A secret draft',visibility:'private',status:'Drafting',progress:10,genres:'Romance',word_count:11,share_progress:true};
await login(alice);assert.equal(await call('claim'),'a');const original=await call('save_wip',[draft]);await login(bob);assert.equal(await call('claim'),'b');
await admin();await db.exec(`insert into public.authors("AUTHOR_ID","AUTHOR_NAME","APPROVAL","EMAIL") values ('a2','Second pen','Approved','a@tests.invalid'),('a3','Third pen','Approved','a3@tests.invalid'),('pending','Pending pen','Pending','a@tests.invalid')`);
await db.exec(read('author-multiple-profiles.sql'));await db.exec(read('author-multiple-profiles.sql'));
await login(alice);assert.deepEqual((await call('profiles')).map(x=>x.id),['a']);assert.equal((await call('manager_for',['a'])).wips[0].id,original);
await assert.rejects(call('manager_for',['b']),/approved author profile required/i);
await assert.rejects(call('email_begin_for',[alice,'a@tests.invalid',randomUUID(),'a'.repeat(64),'a2']),/permission denied/);
await assert.rejects(db.query('select * from public.blk_author_accounts'),/permission denied/);
const hash='a'.repeat(64);const wrong='b'.repeat(64);
await admin();await db.exec('set role service_role');
const first=randomUUID();assert.equal(await call('email_begin_for',[alice,'a@tests.invalid',first,hash,'a2']),'send');
assert.equal(await call('email_verify',[bob,first,hash]),'expired');
assert.equal(await call('email_verify',[alice,first,wrong]),'incorrect');
assert.equal(await call('email_verify',[alice,first,hash]),'linked');
assert.equal(await call('email_verify',[alice,first,hash]),'expired');
await admin();await db.query("update public.blk_author_email_challenges set created_at=now()-interval '2 minutes' where id=$1",[first]);
await db.exec('set role service_role');const second=randomUUID();assert.equal(await call('email_begin_for',[alice,'a3@tests.invalid',second,hash,'a3']),'send');assert.equal(await call('email_verify',[alice,second,hash]),'linked');
await admin();await db.query("update public.blk_author_email_challenges set created_at=now()-interval '2 minutes' where id=$1",[second]);
await db.exec('set role service_role');const mismatch=randomUUID();assert.equal(await call('email_begin_for',[alice,'a@tests.invalid',mismatch,hash,'b']),'not_eligible');assert.equal(await call('email_verify',[alice,mismatch,hash]),'incorrect');
await admin();await db.exec('set role service_role');const occupied=randomUUID();assert.equal(await call('email_begin_for',[reader,'b@tests.invalid',occupied,hash,'b']),'send');assert.equal(await call('email_verify',[reader,occupied,hash]),'review_required');
await login(alice);assert.equal((await call('profiles')).length,3);assert.equal(await call('current'),'a');
const secondDraft=await call('save_wip_for',['a2',{...draft,title:'Different private draft'}]);assert.notEqual(original,secondDraft);
assert.deepEqual((await call('manager_for',['a'])).wips.map(w=>w.id),[original]);
assert.deepEqual((await call('manager_for',['a2'])).wips.map(w=>w.id),[secondDraft]);
await assert.rejects(call('save_wip_for',['a2',{...draft,id:original}]),/not found/i);
await assert.rejects(call('wip_action_for',['a',secondDraft,'remove']),/not found/i);
await call('save_goals_for',['a',2026,{manuscript_goal:2}]);await call('save_goals_for',['a2',2026,{manuscript_goal:5}]);
assert.equal((await call('annual_for',['a',2026])).goals.manuscript_goal,2);
assert.equal((await call('annual_for',['a2',2026])).goals.manuscript_goal,5);
const req=await call('submit_for',['a2','new',{title:'Second pen book'},null]);assert.equal((await call('manager_for',['a2'])).submissions[0].id,req);
assert.equal((await call('manager_for',['a'])).submissions.length,0);
await assert.rejects(call('submit_for',['a2','book',{book_id:'b1',title:'Stolen'},null]),/not found/i);
await assert.rejects(call('submit_for',['a','new',{title:'Wrong pen'},secondDraft]),/complete your project/i);
await login(bob);assert.deepEqual((await call('profiles')).map(x=>x.id),['b']);
for(const [name,args] of [['manager_for',['a2']],['annual_for',['a2',2026]],['save_wip_for',['a2',draft]],['save_goals_for',['a2',2026,{}]],['wip_action_for',['a2',secondDraft,'remove']],['submit_for',['a2','profile',{},null]]])await assert.rejects(call(name,args),/approved author profile required/i);
await login();await assert.rejects(call('profiles'),/permission denied/);assert.equal((await call('public',['a2'])).wips.length,0);
assert.ok(!JSON.stringify(await call('public',['a2'])).includes('a3'));
await login(reader);await assert.rejects(call('subscribe',[secondDraft,true]));
await login(alice);await call('save_wip_for',['a2',{...draft,id:secondDraft,visibility:'public',progress:10}]);
await login(reader);await call('subscribe',[secondDraft,true]);
await login(alice);await call('save_wip_for',['a2',{...draft,id:secondDraft,visibility:'public',progress:50}]);
await login(reader);const notices=await call('notices');assert.ok(notices.some(n=>n.author_id==='a2'&&n.milestone===50));assert.ok(!notices.some(n=>n.author_id==='a'));
await admin();await db.exec(`update public.authors set "APPROVAL"='Pending' where "AUTHOR_ID"='a2'`);await login(alice);assert.ok(!(await call('profiles')).some(p=>p.id==='a2'));await assert.rejects(call('manager_for',['a2']),/approved author profile required/i);
}finally{await db.close();}
});
