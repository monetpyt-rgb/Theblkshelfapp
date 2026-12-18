// Runs against an in-memory database only. No credentials required.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const sql=readFileSync(new URL("../supabase/shelfspace.sql",import.meta.url),"utf8");
test("ShelfSpace ownership, private, handle, link revocation and switching visibility",async()=>{
 const db=new PGlite();
 try {
  const alice="11111111-1111-4111-8111-111111111111", bob="22222222-2222-4222-8222-222222222222";
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    insert into auth.users values ('${alice}'),('${bob}');`);
  await db.exec(sql); await db.exec(sql);
  const login=async user=>{
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||""]);
    await db.exec(user?"set role authenticated":"set role anon");
  };
  const get=async (query,params=[])=>(await db.query("select public."+query+" as result",params)).rows[0].result;
  const mine=()=>get("blk_space_mine()");
  const shared=(name=null,token=null)=>get("blk_space_shared($1,$2)",[name,token]);
  const card={name:"Reader",books:[],authors:[],extras:[],quotes:[]};
  const save=(mode,revision,rotate=false)=>get("blk_space_save($1,$2,$3,$4,$5)",["reader_1",mode,JSON.stringify(card),revision,rotate]);
  await login(alice);
  assert.equal(await mine(),null);
  assert.equal((await save("private",0)).revision,1);
  assert.equal((await mine()).visibility,"private");
  assert.equal((await save("public",0)).error,"conflict");
  await login(bob);
  assert.equal(await mine(),null);
  assert.equal((await save("public",0)).error,"taken");
  await assert.rejects(db.exec("select * from public.blk_shelf_spaces"),/permission denied/);
  await login();
  assert.equal(await shared("reader_1"),null);
  await assert.rejects(mine(),/permission denied/);
  await assert.rejects(save("public",1),/permission denied/);
  await login(alice);
  const first=(await save("link",1)).token;
  await login();
  assert.equal(await shared("reader_1"),null);
  assert.deepEqual(await shared(null,first),{handle:"reader_1",card});
  await login(alice);
  const second=(await save("link",2,true)).token;
  assert.notEqual(first,second);
  assert.equal(await shared(null,first),null);
  await save("public",3);
  await login();
  assert.equal(await shared(null,second),null);
  assert.deepEqual(await shared("reader_1"),{handle:"reader_1",card});
  await login(alice);
  await save("private",4);
  assert.equal(await shared("reader_1"),null);
 } finally { await db.close(); }
});
