import {PGlite} from '@electric-sql/pglite';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {localModule} from './module-loader.mjs';
const {collections,stageFor,goalPercent,validWords,modelFor,foodFor,petAppearance}=await import(localModule('lib/shelflings.ts'));
test('18 companions and 90 stages, exactly two garage choices, milestone floors and validated word entries',()=>{
 assert.equal(collections.flatMap(c=>c.models).length,18);
 assert.deepEqual(collections.find(c=>c.id==='garage').models.map(m=>m[0]),['bike','car']);
 for(const c of collections){assert.ok(existsSync(new URL('../public/shelfling-'+c.id+'.webp',import.meta.url)));for(const m of c.models)assert.equal(modelFor(m[0]).id,c.id);}
 assert.deepEqual([0,24,25,49,50,74,75,99,100].map(stageFor),[0,0,1,1,2,2,3,3,4]);
 assert.equal(goalPercent(999,1000),99);assert.equal(goalPercent(1200,1000),100);assert.equal(goalPercent(100,0),0);
 const all=collections.flatMap(c=>c.models.map(m=>m[0]));
 for(const id of all)assert.ok(foodFor(id).label);
 assert.equal(foodFor('plant').label,'Water');assert.equal(foodFor('bike').label,'Oil can');assert.equal(foodFor('car').label,'Oil can');
 for(const id of ['elephant','zebra','bunny','unicorn'])assert.ok(['Leafy greens','Fresh grass','Carrot','Apple'].includes(foodFor(id).label));
 for(const id of ['panther','leopard','dragon','griffin'])assert.equal(foodFor(id).label,'Meat');
 assert.deepEqual(petAppearance({species:'cat',progress:0,awakened_at:null}),{stage:0,awake:false,garage:false,modelStage:0,mini:false});
 assert.deepEqual(petAppearance({species:'cat',progress:0,awakened_at:'now'}),{stage:0,awake:true,garage:false,modelStage:1,mini:true});
 assert.equal(petAppearance({species:'bike',progress:0,awakened_at:'now'}).modelStage,0);
 assert.equal(petAppearance({species:'cat',progress:25,awakened_at:'now'}).stage,1);
 assert.equal(validWords('1000'),1000);assert.equal(validWords('',true),0);for(const s of ['','1.5','-3','1000001'])assert.throws(()=>validWords(s));
});
test('writing and Shelfling database RPCs isolate authors, deduplicate corrections and preserve evolution',async()=>{
 const db=new PGlite();const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',w='33333333-3333-4333-8333-333333333333',w2='44444444-4444-4444-8444-444444444444';
 try {
 await db.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${a}'),('${b}');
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
 // Daily care migration: previously earned stages and retired daily pets remain intact.
 await db.exec('reset role');
 const careMigration=readFileSync(new URL('../supabase/shelflings-daily-care.sql',import.meta.url),'utf8');
 await db.exec(careMigration);await db.exec(careMigration);
 await login(a);
 reader=await call('blk_shelfling_dashboard','',day);
 assert.equal(reader.pets[0].progress,25);assert.ok(reader.pets[0].awakened_at);assert.equal(reader.pets[0].feed_count,0);
 assert.equal(reader.care.complete,false);assert.ok(reader.options.every(o=>['monthly-books','yearly-books'].includes(o.kind)));
 reader=await call('blk_shelfling_adopt','',day,'yearly-books',year,'plant','Leaf');
 const findPet=(d,kind)=>d.pets.find(p=>p.goal_kind===kind);
 assert.equal(findPet(reader,'yearly-books').awakened_at,null);
 assert.equal(findPet(reader,'yearly-books').progress,25);
 // Idempotent migration also must not wake a newly adopted pet.
 await db.exec('reset role');await db.exec(careMigration);await login(a);
 assert.equal(findPet(await call('blk_shelfling_dashboard','',day),'yearly-books').awakened_at,null);
 reader=await call('blk_reader_reading_checkin',day);
 assert.equal(reader.care.complete,true);
 for(const p of reader.pets){assert.ok(p.awakened_at);assert.equal(p.fed_today,true);assert.equal(p.feed_count,1);assert.equal(p.progress,25);assert.equal(p.last_fed_on,day);}
 reader=await call('blk_reader_reading_checkin',day);assert.equal(reader.pets[0].feed_count,1);
 const tomorrow=(await db.query('select (current_date+1)::text d')).rows[0].d;
 reader=await call('blk_shelfling_dashboard','',tomorrow);
 assert.equal(reader.care.complete,false);assert.equal(reader.pets[0].fed_today,false);assert.equal(reader.pets[0].feed_count,1);
 reader=await call('blk_reader_reading_checkin',tomorrow);assert.equal(reader.pets[0].feed_count,2);assert.equal(reader.pets[0].progress,25);
 // Reader's book completion (not feeding) evolves the pet.
 await db.exec('reset role');await db.exec(`insert into public.blk_shelf_reader_shelves values ('${a}','b2','Finished','${day}'),('${a}','b3','Finished','${day}')`);await login(a);
 reader=await call('blk_shelfling_dashboard','',day);assert.equal(findPet(reader,'monthly-books').progress,75);assert.equal(findPet(reader,'yearly-books').progress,75);
 assert.equal(findPet(reader,'monthly-books').feed_count,2);
 await db.exec('reset role');await db.exec(`insert into public.blk_shelf_reader_shelves values ('${a}','b4','Finished','${day}')`);await login(a);
 reader=await call('blk_shelfling_dashboard','',day);assert.equal(findPet(reader,'yearly-books').progress,100);assert.ok(findPet(reader,'yearly-books').completed_at);
 await assert.rejects(call('blk_reader_reading_checkin','1900-01-01'),/current date/i);
 // Daily word target grants care, but only long-term goals evolve the pets.
 pet=await call('blk_shelfling_dashboard','a',day);assert.equal(pet.care.complete,false);
 assert.equal(findPet(pet,'daily-words').progress,100);assert.ok(findPet(pet,'daily-words').legacy_goal);
 assert.ok(!pet.options.some(o=>o.kind==='daily-words'));
 await assert.rejects(call('blk_shelfling_adopt','a',day,'daily-words',day,'cat','No'),/long-term writing goal/i);
 pet=await call('blk_shelfling_adopt','a',day,'annual-words',year,'dragon','Ember');
 assert.equal(findPet(pet,'annual-words').awakened_at,null);assert.equal(findPet(pet,'annual-words').progress,44);
 await call('blk_author_log_words','a',w,day,4000);
 // Trigger records the meal immediately, even if the pet section is never opened.
 await db.exec('reset role');assert.equal((await db.query(`select count(*)::int n from public.blk_shelfling_feed_days where user_id='${a}' and author_id='a'`)).rows[0].n,3);await login(a);
 pet=await call('blk_shelfling_dashboard','a',day);assert.equal(pet.care.complete,true);assert.equal(findPet(pet,'annual-words').progress,84);assert.ok(findPet(pet,'annual-words').awakened_at);assert.equal(findPet(pet,'annual-words').feed_count,1);
 await call('blk_author_log_words','a',w,day,4000);await call('blk_author_log_words','a',w,day,2000);
 pet=await call('blk_shelfling_dashboard','a',day);assert.equal(findPet(pet,'annual-words').feed_count,1);assert.equal(findPet(pet,'annual-words').fed_today,true);assert.equal(findPet(pet,'annual-words').progress,84);
 const secondPen=await call('blk_shelfling_dashboard','a2',day);assert.equal(secondPen.care.complete,false);assert.equal(secondPen.pets.length,0);
 await assert.rejects(db.query('select * from public.blk_shelfling_feed_days'),/permission denied/i);
 await assert.rejects(db.query('select * from public.blk_reader_reading_checkins'),/permission denied/i);
 await assert.rejects(call('blk_shelfling_award_care','a',day),/permission denied/i);
 await login(b);assert.equal((await call('blk_shelfling_dashboard','',day)).pets.length,0);assert.equal((await call('blk_shelfling_dashboard','',day)).care.complete,false);
 await assert.rejects(call('blk_shelfling_dashboard','a',day),/Approved author/i);
 await assert.rejects(call('blk_author_log_words','a',w,day,10),/Approved author/i);
 await assert.rejects(db.query('select * from public.blk_shelf_shelflings'),/permission denied/i);
 await assert.rejects(db.query('select * from public.blk_author_writing_log'),/permission denied/i);
 // Rest days and reminder queue use the same authenticated ownership and care records.
 await db.exec('reset role');
 await db.exec("create table public.blk_draft_push_devices(id uuid primary key,user_id uuid not null,endpoint text,p256dh text,auth_key text)");
 const restMigration=readFileSync(new URL('../supabase/shelfling-rest-reminders.sql',import.meta.url),'utf8');
 await db.exec(restMigration);await db.exec(restMigration);
 await login(b);
 let reminder=await call('blk_shelfling_reminder_status',day);
 assert.deepEqual([reminder.owned,reminder.due,reminder.enabled],[false,false,false]);
 await assert.rejects(call('blk_shelfling_set_reminder',true,'UTC','00:00',day),/Adopt a Shelfling first/i);
 await assert.rejects(call('blk_author_set_rest_day','a2',day,true),/Approved author/i);
 await login(a);
 await call('blk_shelfling_adopt','a2',day,'draft-words',w2,'cat','Rest buddy');
 reminder=await call('blk_shelfling_reminder_status',day);
 assert.equal(reminder.owned,true);assert.equal(reminder.due,true);
 const before=await call('blk_author_writing_for','a2',day);
 assert.equal(await call('blk_author_set_rest_day','a2',day,true),true);
 const rested=await call('blk_author_writing_for','a2',day);
 assert.deepEqual({...rested,rest_day:false},before);
 const restPet=await call('blk_shelfling_dashboard','a2',day);
 assert.equal(restPet.care.rest_day,true);assert.equal(restPet.care.complete,false);assert.equal(restPet.pets[0].feed_count,0);
 assert.equal((await call('blk_shelfling_reminder_status',day)).due,false);
 assert.equal((await call('blk_author_writing_for','a',day)).rest_day,false);
 await call('blk_shelfling_set_reminder',true,'UTC','00:00',day);
 await assert.rejects(call('blk_shelfling_set_reminder',true,'Invalid/Zone','00:00',day),/valid reminder time/i);
 await assert.rejects(db.query('select * from public.blk_author_rest_days'),/permission denied/i);
 await assert.rejects(db.query('select * from public.blk_shelfling_reminder_preferences'),/permission denied/i);
 await assert.rejects(call('blk_shelfling_worker_claim',8),/permission denied/i);
 await db.exec('reset role');
 const device='55555555-5555-4555-8555-555555555555';
 await db.query("insert into public.blk_draft_push_devices values($1,$2,'https://fcm.googleapis.com/test','key','auth')",[device,a]);
 await db.exec('select public.blk_shelfling_enqueue_reminders()');
 assert.equal((await db.query('select count(*)::int n from public.blk_shelfling_reminder_jobs')).rows[0].n,0);
 await login(a);await call('blk_author_set_rest_day','a2',day,false);
 assert.equal((await call('blk_shelfling_reminder_status',day)).due,true);
 await db.exec('reset role');await db.exec('select public.blk_shelfling_enqueue_reminders();select public.blk_shelfling_enqueue_reminders()');
 assert.equal((await db.query('select count(*)::int n from public.blk_shelfling_reminder_jobs')).rows[0].n,1);
 await db.exec('set role service_role');
 const claimed=(await db.query('select public.blk_shelfling_worker_claim(8) as id')).rows;
 assert.equal(claimed.length,1);
 const id=claimed[0].id,payload=await call('blk_shelfling_worker_payload',id);
 assert.equal(payload.kind,'shelfling-care');assert.equal(payload.channel,'push');
 await login(a);await call('blk_author_set_rest_day','a2',day,true);
 await db.exec('reset role');await db.exec('set role service_role');
 assert.equal(await call('blk_shelfling_worker_payload',id),null);
 await call('blk_shelfling_worker_finish',id,'skipped');
 await login(a);await call('blk_author_set_rest_day','a2',day,false);
 await call('blk_author_log_words','a2',w2,day,2000);
 assert.equal((await call('blk_shelfling_reminder_status',day)).due,false);
 await call('blk_shelfling_set_reminder',false,'UTC','00:00',day);
 assert.equal((await call('blk_shelfling_reminder_status',day)).enabled,false);
 await db.exec('reset role');await db.exec('select public.blk_shelfling_enqueue_reminders()');
 assert.equal((await db.query('select count(*)::int n from public.blk_shelfling_reminder_jobs')).rows[0].n,1);
 // Release is installed without touching live data and is scoped to the exact owned adoption.
 await db.exec('reset role');
 const releaseMigration=readFileSync(new URL('../supabase/shelfling-release.sql',import.meta.url),'utf8');
 const countBefore=(await db.query('select count(*)::int n from public.blk_shelf_shelflings')).rows[0].n;
 await db.exec(releaseMigration);await db.exec(releaseMigration);
 assert.equal((await db.query('select count(*)::int n from public.blk_shelf_shelflings')).rows[0].n,countBefore);
 await login(a);
 const readerBefore=await call('blk_shelfling_dashboard','',day);
 const releaseReader=readerBefore.pets.find(p=>p.goal_kind==='monthly-books');
 assert.ok(releaseReader);assert.ok(releaseReader.feed_count>0);
 const readerOptions=readerBefore.options;
 const penBefore=await call('blk_author_writing_for','a2',day);
 const authorBefore=await call('blk_shelfling_dashboard','a2',day);
 const authorPet=authorBefore.pets.find(p=>p.goal_kind==='draft-words');
 await login(b);
 assert.equal(await call('blk_shelfling_release','','monthly-books',month,releaseReader.created_at),false);
 await assert.rejects(call('blk_shelfling_release','a2',authorPet.goal_kind,authorPet.goal_period,authorPet.created_at),/Approved author/i);
 let bPet=(await call('blk_shelfling_adopt','',day,'monthly-books',month,'cat','Solo')).pets[0];
 assert.equal((await call('blk_shelfling_reminder_status',day)).due,true);
 assert.equal(await call('blk_shelfling_release','','monthly-books',month,bPet.created_at),true);
 assert.deepEqual(await call('blk_shelfling_reminder_status',day),{owned:false,due:false,enabled:false,timezone:null,time:'19:00'});
 await login(a);
 assert.equal(await call('blk_shelfling_release','','monthly-books',month,releaseReader.created_at),true);
 assert.equal(await call('blk_shelfling_release','','monthly-books',month,releaseReader.created_at),false);
 const readerAfter=await call('blk_shelfling_dashboard','',day);
 assert.equal(readerAfter.pets.length,readerBefore.pets.length-1);
 assert.ok(readerAfter.pets.every(p=>p.goal_kind!=='monthly-books'));
 assert.deepEqual(readerAfter.options,readerOptions);
 assert.equal(readerAfter.care.complete,true);
 // Release a completed/draft companion; other pen names and word totals stay intact.
 assert.equal(await call('blk_shelfling_release','a2',authorPet.goal_kind,authorPet.goal_period,authorPet.created_at),true);
 assert.deepEqual(await call('blk_author_writing_for','a2',day),penBefore);
 assert.equal((await call('blk_shelfling_dashboard','a2',day)).pets.length,authorBefore.pets.length-1);
 assert.ok((await call('blk_shelfling_dashboard','a',day)).pets.length>0);
 let replacement=(await call('blk_shelfling_adopt','',day,'monthly-books',month,'zebra','New friend')).pets.find(p=>p.goal_kind==='monthly-books');
 assert.notEqual(replacement.created_at,releaseReader.created_at);
 assert.equal(await call('blk_shelfling_release','','monthly-books',month,releaseReader.created_at),false);
 assert.equal((await call('blk_shelfling_dashboard','',day)).pets.find(p=>p.goal_kind==='monthly-books').name,'New friend');
 await db.exec('reset role');
 assert.equal((await db.query("select count(*)::int n from public.blk_shelfling_feed_days where user_id=$1 and author_id='' and goal_kind='monthly-books' and goal_period=$2",[a,month])).rows[0].n,1); // replacement's current-day meal only
 await login(null);await assert.rejects(call('blk_shelfling_release','','monthly-books',month,replacement.created_at),/permission denied/i);
 await login(null);await assert.rejects(call('blk_shelfling_dashboard','',day),/permission denied/i);await assert.rejects(call('blk_reader_reading_checkin',day),/permission denied/i);
 } finally {await db.close();}
});

test('goal accordion starts closed, toggles independently, and keeps editor and companion children mounted',async()=>{
 const {createRequire}=await import('node:module');
 const {default:ts}=await import('typescript');
 const {default:vm}=await import('node:vm');
 const {createElement}=await import('react');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const require=createRequire(import.meta.url);
 const file=readFileSync(new URL('../components/goal-accordion.tsx',import.meta.url),'utf8');
 const js=ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 // Exercise the component's real render tree and toggle callback with isolated
 // hook instances; use actual React markup generation for accessibility checks.
 function panel(label,id,showLabel,hideLabel,child){
   let initialized=false,state;
   const exports={};
   vm.runInNewContext(js,{exports,require(name){
     if(name==='react') return {useId:()=>id,useState(initial){if(!initialized){state=initial;initialized=true;}return [state,update=>{state=typeof update==='function'?update(state):update;}];}};
     if(name.endsWith('.css'))return {};
     return require(name);
   }});
   const render=()=>exports.GoalAccordion({label,heading:createElement('h3',null,label),summary:createElement('span',null,'Actual progress'),children:child,showLabel,hideLabel});
   const toggle=()=>render().props.children[0].props.children[1].props.onClick();
   return {render,toggle};
 }
 const editor=createElement('input',{defaultValue:'1234',name:'draft'});
 const pet=createElement('div',null,'Existing companion');
 const reader=panel('Reading goals','reader',undefined,undefined,editor);
 const author=panel('Author writing goals','author',undefined,undefined,editor);
 const pets=panel('Reader Shelflings','pets','View','Hide',pet);
 const markup=p=>renderToStaticMarkup(p.render());
 for(const p of [reader,author,pets]) assert.match(markup(p),/aria-expanded="false".*?aria-controls="[^"]+"/);
 assert.match(markup(reader),/View Goals/);assert.match(markup(reader),/aria-hidden="true" inert=""/);
 assert.match(markup(reader),/Actual progress/);assert.match(markup(reader),/value="1234"/);
 reader.toggle();assert.match(markup(reader),/aria-expanded="true"/);assert.match(markup(reader),/Hide Goals/);
 assert.doesNotMatch(markup(reader),/inert=""/);assert.match(markup(author),/aria-expanded="false"/);
 assert.match(markup(pets),/aria-expanded="false"/);
 pets.toggle();assert.match(markup(pets),/aria-expanded="true"/);assert.match(markup(pets),/Existing companion/);
 reader.toggle();assert.match(markup(reader),/aria-expanded="false"/);assert.match(markup(pets),/aria-expanded="true"/);
 reader.toggle();assert.equal(reader.render().props.children[2].props.children.props.children.props.children,editor);
 const css=readFileSync(new URL('../components/shelflings.css',import.meta.url),'utf8');
 assert.match(css,/grid-template-rows:0fr/);assert.match(css,/grid-template-rows:1fr/);
 assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/min-height:44px/);
 for(const name of ['reading-goals','writing-goals','shelflings']){
   const source=readFileSync(new URL('../components/'+name+'.tsx',import.meta.url),'utf8');
   assert.match(source,/<GoalAccordion /);assert.match(source,/<\/GoalAccordion>/);
 }
 const app=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(app,/\.some\(activeEditor\)/);assert.match(app,/aria-hidden="true"\]:not\(\.ga-content-grid\)/);
});

test('notification worker distinguishes private care reminders and existing Draft Shelf alerts',async()=>{
 const {default:vm}=await import('node:vm');
 const handlers={},notices=[],opened=[];const worker={location:{origin:'https://theblkshelfapp.vercel.app'},addEventListener:(n,cb)=>handlers[n]=cb,registration:{showNotification:async(t,o)=>notices.push([t,o])},clients:{matchAll:async()=>[],openWindow:async(url)=>opened.push(url)}};
 vm.runInNewContext(readFileSync(new URL('../public/draft-notifications-sw.js',import.meta.url),'utf8'),{self:worker,URL});
 for(const kind of ['shelfling-care','draft-update']){
  let pending;handlers.push({data:{json:()=>({kind,url:'https://example.org/',tag:'test'})},waitUntil:p=>pending=p});await pending;
  const [,notice]=notices.at(-1);assert.match(notice.body,kind==='shelfling-care'?/Shelfling/:/Draft Shelf/);
  handlers.notificationclick({notification:{data:notice.data,close(){}},waitUntil:p=>pending=p});await pending;
 }
 assert.deepEqual(opened,['https://theblkshelfapp.vercel.app/?shelflingReminder=1','https://theblkshelfapp.vercel.app/?draftNotifications=1']);
});

test('notifications respect safe areas in both Sonner layouts; release requires explicit confirmation',()=>{
 const toaster=readFileSync(new URL('../components/ui/sonner.tsx',import.meta.url),'utf8');
 assert.match(toaster,/top: "calc\(env\(safe-area-inset-top, 0px\) \+ 5rem\)"/);
 assert.match(toaster,/offset=\{safeOffset\}/);assert.match(toaster,/mobileOffset=\{safeOffset\}/);
 assert.match(toaster,/closeButton/);assert.match(toaster,/duration=\{5000\}/);
 const source=readFileSync(new URL('../components/shelflings.tsx',import.meta.url),'utf8');
 assert.match(source,/AlertDialogTrigger asChild/);assert.match(source,/Release Shelfling/);assert.match(source,/Keep Shelfling/);assert.match(source,/Release permanently/);
 assert.match(source,/p_created_at:pet.created_at/);assert.match(source,/onClick=\{release\}/);
 assert.equal((source.match(/onRelease=\{releasePet\}/g)||[]).length,3);
});

test('feeding reminder buttons have readable text even when disabled or outside a themed shelf',()=>{
 const css=readFileSync(new URL('../components/shelflings.css',import.meta.url),'utf8');
 const rule=selector=>{
   const start=css.indexOf(selector+'{');
   assert.notEqual(start,-1,selector);
   return Object.fromEntries(css.slice(start+selector.length+1,css.indexOf('}',start)).split(';').map(d=>d.split(':')));
 };
 const luminance=hex=>hex.slice(1).match(/../g).map(h=>parseInt(h,16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
 assert.match(css,/background:var\(--sl-accent,#d9a45f\);color:#21160f/);
 assert.equal(rule('.sl-reminder-options .sl-button')['min-height'],'44px');
 for(const selector of ['.sl-reminder-options .sl-primary','.sl-reminder-options .sl-button:disabled']){
   const {background,color,opacity}=rule(selector);
   assert.equal(opacity,'1',selector);
   assert.ok(contrast(background,color)>=4.5,selector);
 }
});

test('Shelflings have direct reader care and adoption access and an author manager tab',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const manager=read('components/author-shelf.tsx');
 assert.match(manager,/\["appearance","Profile color"\],\["shelflings","Shelflings"\]/);
 assert.match(manager,/section==="shelflings"&&<Shelflings[^>]*authorId=\{authorId\}[^>]*direct/);
 const shelf=read('components/reading-bookshelf.tsx');
 assert.match(shelf,/onCare=\{pet=>setCare\(\{pet:petKey\(pet\),adopt:false\}\)\}/);
 assert.match(shelf,/onClick=\{\(\)=>\{if\(onCare\)onCare\(pet\)/);
 assert.match(shelf,/direct initialAdoption=\{care.adopt\} preferredPet=\{care.pet\}/);
 assert.match(shelf,/Meet your Shelfling/);
 assert.match(shelf,/Visit Adoption Center/);
 assert.match(read('app/page.tsx'),/onGoals=\{\(\)=>setView\("profile"\)\}/);
 const goals=read('components/reading-goals.tsx');
 assert.ok(goals.indexOf('<Shelflings')>goals.indexOf('</GoalAccordion>'));
 const pets=read('components/shelflings.tsx');
 assert.match(pets,/initialExpanded=\{direct\}/);
 assert.match(pets,/open&&data&&<form className="sl-adoption"/);
 assert.match(pets,/available.length>0&&<><label>Name your Shelfling/);
 assert.match(pets,/focusedPet&&<div className="sl-pet-grid sl-focused-pet"/);
 assert.match(pets,/p_author:authorId,p_day:day/);
});
