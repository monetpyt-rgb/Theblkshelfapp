import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222',reader='33333333-3333-4333-8333-333333333333',unverified='44444444-4444-4444-8444-444444444444';
test('opt-in delivery, queue idempotency, visibility, recipient isolation and cancellation',async()=>{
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
const sql=readFileSync(new URL('../supabase/author-shelf.sql',import.meta.url),'utf8');await db.exec(sql);const delivery=readFileSync(new URL("../supabase/draft-notifications.sql",import.meta.url),"utf8");await db.exec(delivery);await db.exec(delivery);
async function login(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(id?'set role authenticated':'set role anon');}
async function call(name,args=[]){return (await db.query('select public.blk_author_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as r',args)).rows[0].r;}

async function draftCall(name,args=[]){return (await db.query('select public.blk_draft_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as r',args)).rows[0].r;}
async function admin(){await db.exec('reset role');}
async function jobs(){return (await db.query('select j.id,j.channel,j.status,n.kind,n.milestone,n.user_id from public.blk_draft_delivery_jobs j join public.blk_author_notifications n on n.id=j.notice_id order by j.channel,n.kind,n.milestone')).rows;}
const draft={title:'Secret title',visibility:'under_wraps',status:'Drafting',progress:10,genres:'Romance',word_count:11,share_progress:true,share_release_date:true,release_date:'2026-12-31'};
await login(alice);await call('claim');const id=await call('save_wip',[draft]);
await login(reader);await call('subscribe',[id,true]);assert.equal((await draftCall('notification_settings')).email_enabled,false);
await login(bob);await call('subscribe',[id,true]);
await login(reader);await draftCall('set_email',[true]);assert.equal((await draftCall('notification_settings')).email_enabled,true);
const endpoint='https://fcm.googleapis.com/fcm/send/example',key='B'+'a'.repeat(86),auth='b'.repeat(22);
await assert.rejects(draftCall('register_push',['https://example.com/evil',key,auth]));
await assert.rejects(draftCall('register_push',['https://fcm.googleapis.com.evil.test/fcm/send/e',key,auth]));
await draftCall('register_push',[endpoint,key,auth]);assert.equal(await draftCall('push_registered',[endpoint]),true);
await assert.rejects(db.query('select * from public.blk_draft_push_devices'));
await assert.rejects(draftCall('worker_claim'));await assert.rejects(draftCall('worker_vapid',[null,null]));
await login(bob);assert.equal(await draftCall('push_registered',[endpoint]),false);await assert.rejects(draftCall('register_push',[endpoint,key,auth]));
await login(alice);await call('save_wip',[{...draft,id,progress:60}]);
await admin();assert.equal((await jobs()).length,0);
await login(alice);await call('save_wip',[{...draft,id,visibility:'public',progress:80}]);
await login(reader);const notices=await call('notices');assert.ok(notices.some(n=>n.kind==='reveal'));assert.ok(notices.some(n=>n.kind==='milestone'&&n.milestone===75));
await admin();const generated=await jobs();assert.ok(generated.length>=6);assert.ok(generated.every(x=>x.user_id===reader));assert.equal(generated.filter(x=>x.channel==='email').length,generated.filter(x=>x.channel==='push').length);
const claim=await db.query('select * from public.blk_draft_worker_claim()');assert.ok(claim.rows.length>0);
const first=generated.find(x=>x.channel==='email');let payload=await draftCall('worker_payload',[first.id]);assert.equal(payload.email,'r@tests.invalid');assert.equal(payload.title,'Secret title');
await draftCall('worker_finish',[first.id,'sent']);
const sent=await jobs();assert.equal(sent.find(x=>x.id===first.id).status,'sent');
await login(reader);await draftCall('set_email',[false]);
await admin();assert.ok((await jobs()).filter(x=>x.channel==='email'&&x.id!==first.id).every(x=>x.status==='skipped'));
await login(alice);await call('save_wip',[{...draft,id,visibility:'public',progress:100,share_progress:false,share_release_date:false}]);
await admin();const push=(await jobs()).find(x=>x.channel==='push'&&x.kind==='milestone');assert.equal(await draftCall('worker_payload',[push.id]),null);
await login(alice);await call('save_wip',[{...draft,id,visibility:'private'}]);
await admin();assert.equal((await jobs()).length,0);
await login(reader);await draftCall('remove_push',[endpoint]);assert.equal(await draftCall('push_registered',[endpoint]),false);
await login(unverified);await assert.rejects(draftCall('set_email',[true]));
await login();await assert.rejects(draftCall('notification_settings'));
await admin();const vapid=await draftCall('worker_vapid',['public-test','private-test']);assert.deepEqual(vapid,{publicKey:'public-test',privateKey:'private-test'});await login(reader);assert.equal((await draftCall('notification_settings')).vapid_public,'public-test');assert.ok(!Object.hasOwn(await draftCall('notification_settings'),'vapid_private'));
}finally{await db.close();}
});
