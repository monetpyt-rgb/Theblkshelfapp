import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const sql=n=>readFileSync(new URL('../supabase/'+n,import.meta.url),'utf8');
test('Krew rooms and mood privacy, invitations, chapter locking and one vote per member',async()=>{
 const db=new PGlite();
 try{
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',c='33333333-3333-4333-8333-333333333333';
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;create table public.public_library_books("Book_ID" text primary key);insert into public.public_library_books values ('book'),('other'),('third');insert into auth.users values ('${a}'),('${b}'),('${c}');`);
 for(const f of ['reader-schema.sql','shelfspace.sql','shelf-social.sql','krew-rooms.sql','krew-rooms.sql'])await db.exec(sql(f));
 const login=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(id?'set role authenticated':'set role anon')};
 const call=async(s,args=[]) => (await db.query('select '+s+' as result',args)).rows[0].result;
 const save=(h,mode)=>call('public.blk_space_save($1,$2,$3,0,false)',[h,mode,JSON.stringify({name:h,books:[],authors:[],quotes:[],extras:[]})]);
 const mood=(h,action,text='',day=false)=>call('public.blk_krew_mood($1,$2,$3,$4)',[h,action,text,day]);
 const room=(action,args={})=>call('public.blk_krew_rooms_action($1,$2)',[action,JSON.stringify(args)]);
 await login(a);await save('alice','public');await login(b);await save('bobby','public');await login(c);await save('charlie','private');
 await login(a);await call("public.blk_cousins_change('bobby','add')");assert.equal((await mood(null,'set','Book Hangover',true)).text,'Book Hangover');assert.ok((await mood(null,'get')).expiresAt);
 await login(b);assert.equal(await mood('alice','get'),null);await call("public.blk_cousins_change('alice','add')");assert.equal((await mood('alice','get')).text,'Book Hangover');
 await login(c);assert.equal(await mood('alice','get'),null);
 await login(a);assert.equal(await mood(null,'set',''),null);
 const {id}=await room('create',{name:'Test Room',bookId:'book',cover:'Rosewood'});assert.ok(id);
 assert.equal((await room('list'))[0].members,1);
 assert.ok((await room('invite',{id,handle:'charlie'})).error);
 assert.ok((await room('invite',{id,handle:'bobby'})).ok);
 await room('progress',{id,progress:50,chapter:5});await room('post',{id,chapter:5,text:'Spoiler'});
 await login(c);assert.ok((await room('detail',{id,chapter:5})).error);assert.ok((await room('accept',{id})).error);
 await login(b);assert.equal((await room('list'))[0].accepted,false);assert.ok((await room('detail',{id,chapter:5})).error);
 await room('accept',{id});assert.equal((await room('detail',{id,chapter:5})).locked,true);assert.deepEqual((await room('detail',{id,chapter:5})).posts,[]);assert.ok((await room('post',{id,chapter:5,text:'No'})).error);
 await room('progress',{id,progress:50,chapter:5});assert.equal((await room('detail',{id,chapter:5})).posts[0].text,'Spoiler');
 assert.ok((await room('poll',{id,books:['other','third']})).error);await login(a);assert.ok((await room('poll',{id,books:['other','third']})).ok);
 await login(b);await room('vote',{id,bookId:'other'});await room('vote',{id,bookId:'third'});assert.deepEqual((await room('detail',{id,chapter:5})).choices.map(v=>[v.bookId,v.votes,v.mine]),[['other',0,false],['third',1,true]]);
 await assert.rejects(db.query('select * from public.blk_krew_room_posts'),/permission denied/);
 await room('leave',{id});assert.ok((await room('detail',{id,chapter:5})).error);
 await login();await assert.rejects(room('list'),/permission denied/);
 }finally{await db.close()}
});
