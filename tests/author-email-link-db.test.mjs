import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
test('author verification is server-only, reader-bound, email-bound, expiring, rate-limited, single-use and protects existing author data',async()=>{
 const db=new PGlite();
 const reader=randomUUID(),other=randomUUID(),previous=randomUUID(),reader2=randomUUID(),unverified=randomUUID(),author2Previous=randomUUID();
 const hash='a'.repeat(64),wrong='b'.repeat(64);
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table public.authors("AUTHOR_ID" text,"APPROVAL" text,"EMAIL" text,"EMAIL_ADDRESS" text);
 create table public.blk_author_accounts(user_id uuid primary key,author_id text unique not null,linked_at timestamptz default now());
 create table public.blk_author_wips(author_id text);create table public.blk_author_goals(author_id text);
 create table storage.objects(bucket_id text,name text);
 insert into auth.users values ('${reader}','reader@tests.invalid',now()),('${other}','other@tests.invalid',now()),('${previous}','a@tests.invalid',now()),('${reader2}','second@tests.invalid',now()),('${unverified}','no@tests.invalid',null),('${author2Previous}','b@tests.invalid',now());
 insert into public.authors values ('a','Approved','a@tests.invalid',null),('b','Approved','b@tests.invalid',null),('c','Pending','c@tests.invalid',null),('d','Approved','same@tests.invalid',null),('e','Approved','same@tests.invalid',null),('f','Approved',null,'fallback@tests.invalid');
 insert into public.blk_author_accounts(user_id,author_id) values ('${previous}','a'),('${author2Previous}','b');
 insert into public.blk_author_wips values('b');`);
 const sql=readFileSync(new URL('../supabase/author-email-link.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 async function call(name,args){return (await db.query('select public.blk_author_email_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as r',args)).rows[0].r;}
 const id=randomUUID();
 await db.exec('set role authenticated');await assert.rejects(call('begin',[reader,'a@tests.invalid',id,hash]),/permission denied/);await assert.rejects(db.query('select * from public.blk_author_email_challenges'),/permission denied/);
 await db.exec('set role service_role');assert.equal(await call('begin',[unverified,'a@tests.invalid',id,hash]),'unauthenticated');
 assert.equal(await call('begin',[reader,' A@tests.invalid ',id,hash]),'send');
 assert.equal(await call('begin',[reader,'b@tests.invalid',randomUUID(),hash]),'rate_limited');
 assert.equal(await call('verify',[other,id,hash]),'expired');
 assert.equal(await call('verify',[reader,id,wrong]),'incorrect');
 assert.equal(await call('verify',[reader,id,hash]),'linked');assert.equal(await call('verify',[reader,id,hash]),'expired');
 await db.exec('reset role');assert.equal((await db.query("select user_id from public.blk_author_accounts where author_id='a'")).rows[0].user_id,reader);
 await db.exec('set role service_role');const id2=randomUUID();assert.equal(await call('begin',[reader2,'b@tests.invalid',id2,hash]),'send');assert.equal(await call('verify',[reader2,id2,hash]),'review_required');
 await db.exec('reset role');assert.equal((await db.query("select user_id from public.blk_author_accounts where author_id='b'")).rows[0].user_id,author2Previous);
 // Synthetic unknown and ambiguous emails are never sent, and even the correct digest can't link them.
 await db.exec('set role service_role');const id3=randomUUID();assert.equal(await call('begin',[other,'same@tests.invalid',id3,hash]),'not_eligible');assert.equal(await call('verify',[other,id3,hash]),'incorrect');
 await db.exec('reset role');await db.query("update public.blk_author_email_challenges set created_at=now()-interval '2 minutes' where id=$1",[id3]);
 await db.exec('set role service_role');const id4=randomUUID();assert.equal(await call('begin',[other,'fallback@tests.invalid',id4,hash]),'send');assert.equal(await call('verify',[other,id3,hash]),'expired');
 for(let i=0;i<4;i++)assert.equal(await call('verify',[other,id4,wrong]),'incorrect');assert.equal(await call('verify',[other,id4,wrong]),'expired');assert.equal(await call('verify',[other,id4,hash]),'expired');
 await db.exec('reset role');await db.query("update public.blk_author_email_challenges set created_at=now()-interval '2 minutes' where id=$1",[id4]);
 await db.exec('set role service_role');const id5=randomUUID();assert.equal(await call('begin',[other,'fallback@tests.invalid',id5,hash]),'send');
 await db.exec('reset role');await db.query("update public.blk_author_email_challenges set expires_at=now()-interval '1 second' where id=$1",[id5]);
 await db.exec('set role service_role');assert.equal(await call('verify',[other,id5,hash]),'expired');
 }finally{await db.close();}
});
