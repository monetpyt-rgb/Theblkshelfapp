import {PGlite} from '@electric-sql/pglite';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {localModule} from './module-loader.mjs';
const {collections,stageFor,goalPercent,validWords,modelFor}=await import(localModule('lib/shelflings.ts'));
test('18 companions and 90 stages, exactly two garage choices, milestone floors and validated word entries',()=>{
 assert.equal(collections.flatMap(c=>c.models).length,18);
 assert.deepEqual(collections.find(c=>c.id==='garage').models.map(m=>m[0]),['bike','car']);
 for(const c of collections){assert.ok(existsSync(new URL('../public/shelfling-'+c.id+'.webp',import.meta.url)));for(const m of c.models)assert.equal(modelFor(m[0]).id,c.id);}
 assert.deepEqual([0,24,25,49,50,74,75,99,100].map(stageFor),[0,0,1,1,2,2,3,3,4]);
 assert.equal(goalPercent(999,1000),99);assert.equal(goalPercent(1200,1000),100);assert.equal(goalPercent(100,0),0);
 assert.equal(validWords('1000'),1000);assert.equal(validWords('',true),0);for(const s of ['','1.5','-3','1000001'])assert.throws(()=>validWords(s));
});
test('writing and Shelfling database RPCs isolate authors, deduplicate corrections and preserve evolution',async()=>{
 const db=new PGlite();const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',w='33333333-3333-4333-8333-333333333333',w2='44444444-4444-4444-8444-444444444444';
 try {
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;
 create table public.authors("AUTHOR_ID" text, "APPROVAL" text);insert into public.authors values ('a','approved'),('a2','approved'),('b','approved');
 create table public.blk_author_accounts(user_id uuid,author_id text);insert into public.blk_author_accounts values('${a}','a'),('${a}','a2'),('${b}','b');
 create table public.blk_author_wips(id uuid primary key,author_id text,title text,word_count int not null,word_goal int,position int default 0,created_at timestamptz default now(),updated_at timestamptz default now(),completed_at timestamptz,archived_at timestamptz,published_at timestamptz);
 insert into public.blk_author_wips(id,author_id,title,word_count,word_goal) values('${w}','a','Draft',0,4000),('${w2}','a2','Private second pen',20,1000);
 create table public.blk_author_goals(author_id text,year int,words_written int,word_goal int,manuscript_goal int,publication_goal int);
 insert into public.blk_author_goals values('a',extract(year from current_date)::int,200,5000,0,0);
 create table public.books("Book_ID" text,"Author_ID" text,"Is_Live" text,"Release/Expected_Release_Date" text);
 create table public.blk_shelf_reading_goals(user_id uuid,monthly_books int,yearly_books int,monthly_authors int,yearly_authors int);
 insert into public.blk_shelf_reading_goals values('${a}',4,4,0,0),('${b}',3,0,0,0);
 create table public.blk_shelf_reader_shelves(user_id uuid,book_id text,status text,completed_on date);
 create table public.public_library_books("Book_ID" text,"Author_ID" text,"Author_Name" text);
 insert into public.blk_shelf_reader_shelves values('${a}','b1','Finished',current_date);
 `);
 const existing=readFileSync(new URL('../supabase/author-multiple-profiles.sql',import.meta.url),'utf8');
 await db.exec(existing.match(/create or replace function public\.blk_author_require_profile[\s\S]*?end \$\$;/)[0]);
 const migration=readFileSync(new URL('../supabase/shelflings-writing.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 const dailyMigration=readFileSync(new URL('../supabase/shelflings-daily-writing.sql',import.meta.url),'utf8');await db.exec(dailyMigration);await db.exec(dailyMigration);
 const day=(await db.query('select current_date::text d')).rows[0].d,year=day.slice(0,4),month=day.slice(0,7);
 async function login(uid){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);await db.exec(uid?'set role authenticated':'set role anon');}
 async function call(name,...args){return (await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') r',args)).rows[0].r;}
 await login(a);await call('blk_author_save_daily_goal','a',750);await call('blk_author_save_daily_goal','a2',2000);
 let data=await call('blk_author_log_words','a',w,day,1000);
 assert.equal(data.daily_goal,750);assert.equal(data.daily_words,1000);assert.equal(data.drafts[0].word_count,1000);assert.equal(data.year_logged,1000);
 data=await call('blk_author_log_words','a',w,day,1000);assert.equal(data.drafts[0].word_count,1000);
 data=await call('blk_author_log_words','a',w,day,1500);assert.equal(data.drafts[0].word_count,1500);assert.equal(data.daily_words,1500);
 assert.equal((await call('blk_author_writing_for','a2',day)).daily_goal,2000);assert.equal((await call('blk_author_writing_for','a2',day)).daily_words,0);
 await assert.rejects(call('blk_author_log_words','a',w2,day,100),/not found/i);
 let goals=await call('blk_shelfling_dashboard','a',day);
 assert.equal(goals.options.find(o=>o.kind==='daily-words').current_value,1500);
 assert.equal(goals.options.find(o=>o.kind==='daily-words').target,750);
 assert.equal(goals.options.find(o=>o.kind==='daily-words').period,day);
 assert.equal((await call('blk_shelfling_dashboard','a2',day)).options.find(o=>o.kind==='daily-words').current_value,0);
 await call('blk_author_save_daily_goal','a',4000);
 let dailyPet=await call('blk_shelfling_adopt','a',day,'daily-words',day,'cat','Daily companion');
 assert.equal(dailyPet.pets.find(p=>p.goal_kind==='daily-words').progress,37);
 await assert.rejects(call('blk_shelfling_adopt','a',day,'daily-words','1900-01-01','cat','Old'),/set a goal/i);
 let pet=await call('blk_shelfling_adopt','a',day,'draft-words',w,'cane-corso','Stormi');assert.equal(pet.pets.find(p=>p.goal_kind==='draft-words').progress,37);
 assert.equal(pet.options.find(o=>o.kind==='annual-words').current_value,1700);
 await call('blk_author_log_words','a',w,day,4000);pet=await call('blk_shelfling_dashboard','a',day);assert.equal(pet.pets.find(p=>p.goal_kind==='daily-words').progress,100);assert.ok(pet.pets.find(p=>p.goal_kind==='daily-words').completed_at);assert.equal(pet.pets.find(p=>p.goal_kind==='draft-words').progress,100);assert.ok(pet.pets.find(p=>p.goal_kind==='draft-words').completed_at);
 await call('blk_author_log_words','a',w,day,2000);pet=await call('blk_shelfling_dashboard','a',day);assert.equal(pet.pets.find(p=>p.goal_kind==='daily-words').progress,100);assert.equal(pet.pets.find(p=>p.goal_kind==='draft-words').progress,100);assert.ok(pet.pets.find(p=>p.goal_kind==='draft-words').completed_at);
 let reader=await call('blk_shelfling_adopt','',day,'monthly-books',month,'bike','Blue');assert.equal(reader.pets[0].progress,25);
 await assert.rejects(call('blk_shelfling_adopt','',day,'yearly-books',year,'truck','No'),/check constraint/i);
 await assert.rejects(call('blk_shelfling_adopt','',day,'yearly-books','1900','car','No'),/set a goal/i);
 await login(b);assert.equal((await call('blk_shelfling_dashboard','',day)).pets.length,0);
 await assert.rejects(call('blk_shelfling_dashboard','a',day),/Approved author/i);
 await assert.rejects(call('blk_author_log_words','a',w,day,10),/Approved author/i);
 await assert.rejects(db.query('select * from public.blk_shelf_shelflings'),/permission denied/i);
 await assert.rejects(db.query('select * from public.blk_author_writing_log'),/permission denied/i);
 await login(null);await assert.rejects(call('blk_shelfling_dashboard','',day),/permission denied/i);
 } finally {await db.close();}
});
