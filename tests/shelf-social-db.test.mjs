import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const sql=name=>readFileSync(new URL('../supabase/'+name,import.meta.url),'utf8');
test('Cousins privacy, duplicate handles, public review links and requests',async()=>{
 const db=new PGlite();try{
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',c='33333333-3333-4333-8333-333333333333';
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;create table public.public_library_books("Book_ID" text primary key);insert into public.public_library_books values ('book');insert into auth.users values ('${a}'),('${b}'),('${c}');`);
 await db.exec(sql('reader-schema.sql'));await db.exec(sql('shelfspace.sql'));await db.exec(sql('shelf-social.sql'));await db.exec(sql('shelf-social.sql'));await db.exec(sql('kin-stats.sql'));await db.exec(sql('kin-stats.sql'));
 const login=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec(id?'set role authenticated':'set role anon');};
 const rpc=async (statement,args=[]) => (await db.query('select '+statement+' as result',args)).rows[0].result;
 const card=name=>JSON.stringify({name,books:[],authors:[],quotes:[],extras:[]});
 const save=(h,mode,name,rev=0)=>rpc('public.blk_space_save($1,$2,$3,$4,false)',[h,mode,card(name),rev]);
 const search=q=>rpc('public.blk_space_search($1)',[q]);
 const lookup=h=>rpc('public.blk_space_shared($1,null)',[h]);
 const stats=(h=null,t=null)=>rpc('public.blk_kin_stats($1,$2)',[h,t]);
 const change=(h,action)=>rpc('public.blk_cousins_change($1,$2)',[h,action]);
 await login(a);assert.equal((await save('alice','public','Alice')).revision,1);
 await login(b);assert.equal((await save('alice','private','Bob')).error,'taken');
 await save('bob','private','Secret Bob');
 await login(c);await save('charlie','link','Hidden Charlie');
 await login();assert.deepEqual(await search('bob'),[]);assert.equal(await lookup('bob'),null);assert.equal(await stats('bob'),null);assert.equal(await stats('charlie'),null);assert.equal(await stats(),null);assert.deepEqual(await stats('alice'),{kin:0,books:0,reviews:0,mutual:null});
 await login(a);assert.deepEqual(await search('bo'),[]);assert.deepEqual(await search('bob'),[{handle:'bob',name:null,private:true}]);
 assert.deepEqual(await search('charlie'),[]);assert.equal((await change('bob','add')).mine[0].accepted,false);assert.equal(await lookup('bob'),null);assert.equal(await stats('bob'),null);
 await login(b);assert.equal((await rpc('public.blk_cousins_list()')).requests[0].handle,'alice');
 await change('alice','accept'); await login(a);assert.equal((await lookup('bob')).card.name,'Secret Bob');assert.equal((await stats('bob')).books,0);assert.equal((await stats()).kin,1);
 await login(b); await change('alice','revoke'); await login(a);assert.equal(await lookup('bob'),null);
 await login(b);await change('alice','add');assert.equal((await rpc('public.blk_cousins_list()')).mine[0].accepted,true);
 await rpc("public.blk_shelf_set_review('book',5,'Great')");
 await login(a);await rpc("public.blk_shelf_set_review('book',5,'Excellent')");await rpc("public.blk_shelf_set_book('book','Reading',false)");assert.deepEqual(await stats(),{kin:0,books:1,reviews:1,mutual:null});
 await login();const reviews=await rpc("public.blk_shelf_book_reviews('book',0)");assert.deepEqual(reviews.reviews.map(r=>r.profileHandle).sort(),['alice',null]);
 await db.exec('reset role');await db.exec(sql('reader-review-reactions.sql'));await db.exec(sql('reader-review-reactions.sql'));
 await login();assert.deepEqual((await rpc("public.blk_shelf_book_reviews('book',0)")).reactions,{couldHaveBeenBetter:0,likedIt:0,loveIt:2});
 await login(a);await assert.rejects(rpc("public.blk_shelf_set_review('book',3,'')"),/blk_shelf_low_rating_review/);
 await rpc("public.blk_shelf_set_review('book',3,'The pacing was slow. I wanted a stronger ending.')");
 await login(b);await rpc("public.blk_shelf_set_review('book',4,'')");
 await login();const reactionTotals=await rpc("public.blk_shelf_book_reviews('book',0)");
 assert.deepEqual(reactionTotals.reactions,{couldHaveBeenBetter:1,likedIt:1,loveIt:0});assert.equal(reactionTotals.count,2);
 assert.deepEqual((await rpc("public.blk_shelf_book_reviews('book',50)")).reactions,reactionTotals.reactions);

 await login(a);await save('alice','private','Alice',1);await login(b);assert.equal(await lookup('alice'),null);
 assert.equal((await rpc('public.blk_cousins_list()')).mine[0].accepted,false);
 await login();assert.ok((await rpc("public.blk_shelf_book_reviews('book',0)")).reviews.every(r=>r.profileHandle===null));
 await assert.rejects(db.query('select * from public.blk_shelf_cousins'),/permission denied/);
 await login(c);await save('charlie','public','Charlie',1);await login(a);await change('charlie','add');await login(b);await change('charlie','add');await login(a);await change('bob','add');await login(b);await change('alice','accept');await login(a);assert.equal((await stats('bob')).mutual,1);assert.equal((await stats()).kin,2);await login(b);await change('alice','revoke');await login(a);assert.equal(await stats('bob'),null);
 }finally{await db.close();}
});
