import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/author-reading-orders.sql',import.meta.url),'utf8');
const user='11111111-2222-4333-8444-555555555555';
const other='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const books=[{bookId:'B2',note:'Read first',optional:false},{bookId:'B1',note:'Bonus',optional:true}];
test('reading order ownership, publication, order, validation, and archival',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.authors("AUTHOR_ID" text,"APPROVAL" text);
 create table public.blk_author_accounts(user_id uuid,author_id text);
 create table public.books("Book_ID" text,"Author_ID" text,"Title" text,"CoverImagePath" text,"Is_Live" text);
 create view public.public_books as select * from public.books where "Is_Live"='Yes';
 insert into authors values ('A1','approved'),('A2','approved'),('A3','approved'),('A4','pending');
 insert into blk_author_accounts values ('${user}','A1'),('${user}','A3'),('${other}','A2'),('${user}','A4');
 insert into books values ('B1','A1','Book one','1.jpg','Yes'),('B2','A1','Book two','2.jpg','Yes'),('B3','A2','Other author','3.jpg','Yes'),('B4','A1','Not live','4.jpg','No');
 create function public.blk_author_require_profile(p_author text) returns text language plpgsql stable security definer set search_path='' as $$
 begin
  if p_author is null or not exists(select 1 from public.blk_author_accounts l join public.authors a on a."AUTHOR_ID"=l.author_id where l.user_id=auth.uid() and l.author_id=p_author and lower(a."APPROVAL")='approved') then
   raise exception 'Approved author profile required';
  end if;
  return p_author;
 end $$;
 `);
 await db.exec(migration);
 await db.exec(migration); // Idempotent
 const query=async(sql,params=[]) => (await db.query(sql,params)).rows[0]?.v;
 const setUser=async(id)=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
 const manage=aid=>query('select blk_reading_orders_manage($1) v',[aid]);
 const published=aid=>query('select blk_reading_orders_public($1) v',[aid]);
 const save=(aid,id,visible,items=books)=>query('select blk_reading_orders_save($1,$2,$3,$4,$5,$6::jsonb) v',[aid,id,'My order','Start here!',visible,JSON.stringify(items)]);
 assert.equal(await query("select has_table_privilege('anon','public.blk_author_reading_orders','SELECT') v"),false);
 assert.equal(await query("select has_table_privilege('authenticated','public.blk_author_reading_orders','SELECT') v"),false);
 assert.equal(await query("select has_function_privilege('anon','public.blk_reading_orders_manage(text)','EXECUTE') v"),false);
 assert.equal(await query("select has_function_privilege('anon','public.blk_reading_orders_save(text,uuid,text,text,boolean,jsonb)','EXECUTE') v"),false);
 assert.equal(await query("select has_function_privilege('anon','public.blk_reading_orders_public(text)','EXECUTE') v"),true);
 await setUser(user);
 const id=await save('A1',null,false);
 assert.equal((await manage('A1'))[0].id,id);
 assert.deepEqual(await published('A1'),[]);
 await assert.rejects(save('A1',id,true,[]),/1–100 books/);
 await assert.rejects(save('A1',id,true,[{bookId:'B3',note:'',optional:false}]),/own author catalog/);
 await assert.rejects(save('A1',id,true,[{bookId:'B4',note:'',optional:false}]),/own author catalog/);
 await assert.rejects(save('A1',id,true,[books[0],books[0]]),/appear only once/);
 await assert.rejects(save('A4',null,false,[]),/Approved author profile/);
 await save('A1',id,true);
 let list=await published('A1');assert.equal(list[0].title,'My order');
 assert.deepEqual(list[0].items.map(i=>i.bookId),['B2','B1']);
 assert.equal(list[0].items[1].optional,true);assert.equal(list[0].items[0].note,'Read first');
 await setUser(other);
 await assert.rejects(manage('A1'),/Approved author profile/);
 await assert.rejects(save('A1',id,false),/Approved author profile/);
 await assert.rejects(save('A2',id,false,[]),/not found/);
 await assert.rejects(query('select blk_reading_orders_archive($1,$2) v',['A2',id]),/not found/);
 await setUser(user);
 await save('A1',id,false);assert.deepEqual(await published('A1'),[]);
 await save('A1',id,true,[books[1],books[0]]);assert.deepEqual((await published('A1'))[0].items.map(i=>i.bookId),['B1','B2']);
 await db.exec(`update books set "Is_Live"='No' where "Book_ID"='B2'`);
 assert.deepEqual((await published('A1'))[0].items.map(i=>i.bookId),['B1']);
 await db.exec(`update authors set "APPROVAL"='pending' where "AUTHOR_ID"='A1'`);
 assert.deepEqual(await published('A1'),[]);await assert.rejects(manage('A1'),/Approved author profile/);
 await db.exec(`update authors set "APPROVAL"='approved' where "AUTHOR_ID"='A1'`);
 await query('select blk_reading_orders_archive($1,$2) v',['A1',id]);
 assert.deepEqual(await manage('A1'),[]);assert.deepEqual(await published('A1'),[]);
 }finally{await db.close();}
});
