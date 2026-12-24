import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = name => readFileSync(new URL("../"+name,import.meta.url),"utf8");
const moduleUrl = source => "data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64");
const lib = moduleUrl(read("lib/shelfspace.ts"));
const {safeSettings,blank,linkFor,music,palettes,patterns,profileIssues,ProfileFieldError,PUBLIC_APP_ORIGIN}=await import(lib);
const owner={handle:"reader_1",visibility:"private",card:{...blank,name:"Reader",books:["book1","book2"]},revision:0};
const token="b7b8bc45-8ba2-4540-9cdd-8fc8f9051f10";
const base="https://test.invalid";
test("Shared app links always use the production Vercel origin, with privacy preserved",()=>{
  const production="https://theblkshelfapp.vercel.app";
  assert.equal(PUBLIC_APP_ORIGIN,production);
  for(const currentOrigin of [production,"https://test.invalid","https://preview.chatgpt.site","https://chatgpt.com","http://localhost:3000"]){
    assert.equal(linkFor({...owner,token},currentOrigin),"");
    assert.equal(linkFor({...owner,visibility:"link",token},currentOrigin),production+"/#space="+token);
    assert.equal(linkFor({...owner,visibility:"public",token},currentOrigin),production+"/?reader=reader_1");
  }
  assert.equal(linkFor({...owner,visibility:"link",token:"invalid"}),"");
  const source=read("components/shelfspace.tsx");
  assert.match(source,/const url=data \? linkFor\(data\) : ""/);
  const page=read("app/page.tsx");
  for(const name of ["createReaderAccount","requestReaderPasswordReset","resendReaderConfirmation"]){
    assert.ok(page.split("\n").some(line=>line.includes(name+"(")&&line.includes("PUBLIC_APP_ORIGIN")),name+" uses the production app");
  }
});
test("At most five unique books; no email default, extra account fields or foreign image URLs",()=>{
  const write=card=>safeSettings({...owner,card:{...owner.card,...card}});
  assert.throws(()=>write({books:["x","x"]}));
  assert.throws(()=>write({books:["a","b","c","d","e","f"]}));
  assert.throws(()=>write({quotes:Array(6).fill({text:"hi",source:"A"})}));
  assert.throws(()=>write({avatar:"https://test.invalid/tracker"}));
  assert.throws(()=>write({name:"test@example.org"}));
  assert.throws(()=>safeSettings({...owner,handle:"admin"}));
  assert.deepEqual(write({shelf:["secret"],email:"private",user_id:"1",quotes:[{text:"Quote",source:"Book",token}]}).card,
    {...owner.card,quotes:[{text:"Quote",source:"Book"}]});
});
test("Only supported song links; discard extra share parameters",()=>{
  const track="https://open.spotify.com/track/1a2b3c4d5e6f7g8h9i0j1k";
  assert.equal(music(track+"?si=private").href,track);
  assert.equal(music("https://music.apple.com/us/album/example/123?i=456&other=x").embed,"https://embed.music.apple.com/us/album/example/123?i=456");
  assert.ok(music("https://music.apple.com/us/song/test/123"));
  for(const value of ["https://music.apple.com/us/album/song/123","https://music.apple.com.evil.test/us/song/test/1","javascript:alert(1)",track+"/more","https://open.spotify.com/playlist/test"])
    assert.equal(music(value),null);
});
const fake=moduleUrl(`
export const authenticatedReader=async req=>req.headers.get("authorization")==="Bearer sample";
export const readerJson=(body,status=200)=>Response.json(body,{status});
export const readerRpc=(req,name,args)=>globalThis.rpc(name,args);
`);
const route=await import(moduleUrl(read("app/api/shelfspace/route.ts")
  .replaceAll("@/lib/reader-server",fake).replaceAll("@/lib/reader-storage",fake).replaceAll("@/lib/shelfspace",lib)));
const req=(method,body,login=false)=>new Request(base,{method,body:JSON.stringify(body),headers:login?{authorization:"Bearer sample"}:{}});
test("Owner operations require authentication; only curated data passed; no stale saves",async()=>{
  assert.equal((await route.GET(req("GET"))).status,401);
  assert.equal((await route.PUT(req("PUT",owner))).status,401);
  globalThis.rpc=(name,args)=>{
    assert.equal(name,"blk_space_save");
    assert.deepEqual(args,{p_card:owner.card,p_handle:owner.handle,p_visibility:"private",p_revision:0,p_rotate:false});
    return {revision:1,token:null};
  };
  const result=await route.PUT(req("PUT",{...owner,user_id:"wrong",token},true));
  assert.equal(result.status,200);
  globalThis.rpc=()=>({error:"conflict"});
  assert.equal((await route.PUT(req("PUT",owner,true))).status,409);
});
test("A visitor cannot request the owner's fields or combine lookup modes",async()=>{
  globalThis.rpc=(name,args)=>{
    assert.equal(name,"blk_space_shared");
    return args.p_token===token?{...owner,token,email:"hidden",card:{...owner.card,secret:"private"}}:null;
  };
  for(const data of [{},{handle:"reader_1"},{token:"invalid"},{handle:"reader_1",token}])
    assert.equal((await route.POST(req("POST",data))).status,404);
  const data=await (await route.POST(req("POST",{token}))).json();
  assert.deepEqual(data,{handle:owner.handle,card:owner.card});
});


test("My Shelf supports all existing and new profile colors and animal prints",()=>{
  for(const theme of palettes) for(const pattern of patterns){
    const settings=safeSettings({...owner,card:{...owner.card,theme,pattern}});
    assert.equal(settings.card.theme,theme);
    assert.equal(settings.card.pattern,pattern);
  }
  assert.ok(palettes.length >= 15);
  assert.ok(patterns.includes("Leopard") && patterns.includes("Zebra"));
  assert.throws(()=>safeSettings({...owner,card:{...owner.card,theme:"unknown"}}));
  assert.throws(()=>safeSettings({...owner,card:{...owner.card,pattern:"unknown"}}));
});

test("Profile errors name every invalid field and keep valid data intact",()=>{
  const draft={...owner,handle:"a",card:{...owner.card,name:"",song:"https://open.spotify.com/playlist/test",quotes:[{text:"Bad\tformat",source:"Book"}]}};
  assert.deepEqual(profileIssues(draft).map(x=>x.field),["handle","name","song","quotes.0.text"]);
  assert.throws(()=>safeSettings(draft),error=>error instanceof ProfileFieldError && error.field==="handle");
  const track="https://open.spotify.com/track/1a2b3c4d5e6f7g8h9i0j1k";
  const valid={...owner,card:{...owner.card,song:track,songTitle:"Track title"}};
  assert.deepEqual(profileIssues(valid),[]);
  assert.equal(safeSettings(valid).card.songTitle,"Track title");
  assert.deepEqual(profileIssues({...valid,card:{...valid.card,songTitle:"a".repeat(121)}}).map(x=>x.field),["songTitle"]);
});
test("Profile save errors identify the field, or explain a non-field failure",async()=>{
  const malformed={...owner,card:{...owner.card,name:""}};
  const bad=await route.PUT(req("PUT",malformed,true));
  assert.equal(bad.status,400);
  assert.equal((await bad.json()).field,"name");
  globalThis.rpc=()=>({error:"taken"});
  const taken=await route.PUT(req("PUT",owner,true));
  assert.equal(taken.status,409);
  assert.equal((await taken.json()).field,"handle");
  globalThis.rpc=()=>({error:"invalid_song_title"});
  assert.equal((await (await route.PUT(req("PUT",owner,true))).json()).field,"songTitle");
  globalThis.rpc=()=>({error:"too_large"});
  const tooLarge=await route.PUT(req("PUT",owner,true));
  assert.equal(tooLarge.status,413);
  assert.match((await tooLarge.json()).error,/smaller profile and banner pictures/);
});

test("Profile music is one compact inline player after the bio, with full-width names",()=>{
  const source=read("components/shelfspace.tsx");
  const song=source.slice(source.indexOf("function Song("),source.indexOf("export function SpaceCard"));
  assert.match(song,/className="ss-music-strip"/);
  assert.match(song,/height = track.service === "Spotify" \? 80 : 175/);
  assert.match(song,/preview \? <div className="ss-music-preview"/);
  assert.match(song,/loading="lazy"/);
  assert.doesNotMatch(song,/setPlay|setSpin|aria-expanded|autoplay/);
  assert.doesNotMatch(source,/ss-vinyl-/);
  const card=source.slice(source.indexOf("export function SpaceCard"),source.indexOf("function Share("));
  assert.ok(card.indexOf('className="ss-bio"') < card.indexOf("<Song key="));
  assert.match(card,/className="ss-profile-identity"/);
  assert.match(card,/--ss-name-factor/);
});
