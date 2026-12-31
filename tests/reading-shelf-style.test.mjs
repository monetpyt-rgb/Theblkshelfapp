import {test} from "node:test";
import assert from "node:assert/strict";
import {cleanShelfStyle,defaultShelfStyle,moveBook,orderBooks} from "../lib/reading-shelf-style.ts";
test("defaults are safe; invalid settings cannot add arbitrary fields or images",()=>{
 assert.deepEqual(cleanShelfStyle({}),defaultShelfStyle);
 const s=cleanShelfStyle({finish:"malicious",wall:"Olive",view:"list",order:{Favorites:["a","a","b",null]},lights:false,decor:[{kind:"Plant",section:"Reading",side:"right"},{kind:"Plant",section:"Reading",side:"left"},{kind:"not allowed",section:"Finished"}],pet:{key:"k",section:"Reading",side:"right"},private:"no"});
 assert.equal(s.finish,"Walnut");assert.equal(s.wall,"Olive");assert.equal(s.view,"list");assert.deepEqual(s.order.Favorites,["a","b"]);
 assert.equal(s.decor.length,1);assert.equal(s.pet.section,"Reading");assert.equal(s.private,undefined);
});
test("reordering retains all real saved books and handles a missing book",()=>{
 const books=[{id:"a"},{id:"b"},{id:"c"},{id:"d"}];
 assert.deepEqual(orderBooks(books,["c","gone","a"]).map(b=>b.id),["c","a","b","d"]);
 assert.deepEqual(moveBook(["a","b","c"],"c","a"),["c","a","b"]);
 assert.deepEqual(moveBook(["a","b","c"],"missing","b"),["a","b","c"]);
});
test("legacy saved styles preserve finish, wall, settings and decor when new fields default",()=>{
 const legacy={version:1,finish:"Blush",wall:"Olive",lights:false,view:"list",decor:[{kind:"Frame",section:"Finished",side:"right"}],order:{Finished:["a"]},pet:{key:"pet",section:"Favorites",side:"left"}};
 const clean=cleanShelfStyle(legacy);
 for(const k of Object.keys(legacy))assert.deepEqual(clean[k],legacy[k]);
 assert.equal(clean.trim,"Classic");assert.equal(clean.lightStyle,"Warm fairy");
});
test("all finishes, walls, trims, lights and decor mix independently",async()=>{
 const {finishes,walls,trims,lightStyles,decorKinds,shelfSections,decorLimit}=await import("../lib/reading-shelf-style.ts");
 const decor=shelfSections.flatMap(section=>decorKinds.map(kind=>({kind,section,side:"right"})));
 for (const finish of finishes) for(const wall of walls) {
  const s=cleanShelfStyle({finish,wall,trim:"Pearl ribbon",lightStyle:"Golden stars",lights:true,decor});
  assert.equal(s.finish,finish);assert.equal(s.wall,wall);
  assert.equal(s.trim,"Pearl ribbon");assert.equal(s.lightStyle,"Golden stars");
  assert.equal(s.decor.length,decorLimit);
 }
 for(const trim of trims) for(const lightStyle of lightStyles) {
  const s=cleanShelfStyle({trim,lightStyle,finish:"Emerald",wall:"Rose floral"});
  assert.equal(s.trim,trim);assert.equal(s.lightStyle,lightStyle);
  assert.equal(s.finish,"Emerald");assert.equal(s.wall,"Rose floral");
 }
 assert.equal(cleanShelfStyle({trim:"bad",lightStyle:"bad"}).trim,"Classic");
 assert.equal(cleanShelfStyle({trim:"bad",lightStyle:"bad"}).lightStyle,"Warm fairy");
});
test("every decor crop has valid pixel bounds and every textured wall maps to a unique tile",async()=>{
 const {decorKinds,decorSprite,wallTexture,textureWalls}=await import("../lib/reading-shelf-style.ts");
 for (const kind of decorKinds) {
  const s=decorSprite(kind);
  assert.ok(s.x>=0&&s.y>=0&&s.width>0&&s.height>0&&s.x+s.width<=s.atlasWidth&&s.y+s.height<=s.atlasHeight);
  assert.ok(s.overhang>=0&&s.overhang<s.height);
 }
 assert.equal(new Set(textureWalls.map(w=>JSON.stringify(wallTexture(w)))).size,6);
 assert.equal(wallTexture("Warm wood"),null);
});
test("collector looks preserve books, placements, view, and pet and can be individually changed",async()=>{
 const {shelfLooks,applyShelfLook,collectorDecor,collectorWalls,wallTexture,decorSprite}=await import("../lib/reading-shelf-style.ts");
 const before=cleanShelfStyle({finish:"Rose satin",wall:"Rose floral",trim:"Pearl ribbon",lightStyle:"Pink hearts",lights:false,view:"list",decor:[{kind:"Teddy bear",section:"Favorites",side:"left"},{kind:"Chess pieces",section:"Reading",side:"right"}],order:{Favorites:["abc","def"]},pet:{key:"dog",section:"Reading",side:"right"}});
 assert.equal(shelfLooks.length,4);
 for(const look of shelfLooks){
  const after=applyShelfLook(before,look);
  assert.deepEqual(cleanShelfStyle(after),after);
  for(const k of ["decor","order","pet","view"])assert.deepEqual(after[k],before[k]);
  assert.equal(after.finish,look.finish);
  assert.equal(after.wall,look.wall);
  assert.equal(after.lightStyle,look.lightStyle);
  assert.equal(after.lights,true);
  assert.equal(cleanShelfStyle({...after,finish:"Blush",lightStyle:"Pink hearts"}).wall,look.wall);
 }
 assert.equal(collectorDecor.length,16);
 const sprites=collectorDecor.map(d=>decorSprite(d));
 assert.equal(new Set(sprites.map(s=>JSON.stringify(s))).size,16);
 for(const sprite of sprites){assert.equal(sprite.src,"/reading-shelf-collectors.png");assert.equal(sprite.overhang,0);}
 const textures=collectorWalls.map(w=>wallTexture(w));
 assert.equal(new Set(textures.map(t=>JSON.stringify(t))).size,4);
 for(const t of textures){assert.equal(t.src,"/reading-shelf-collector-walls.png");assert.equal(t.cols,2);assert.equal(t.rows,2);}
 const {readFileSync}=await import("node:fs");
 for(const file of ["reading-shelf-collectors.png","reading-shelf-collector-walls.png"]){
  const png=readFileSync(new URL("../public/"+file,import.meta.url));
  assert.equal(png.readUInt32BE(16),1254);assert.equal(png.readUInt32BE(20),1254);
 }
});

test("candles use a mini scale while other decorations and saved placements remain unchanged",async()=>{
 const {decorScale,decorKinds}=await import("../lib/reading-shelf-style.ts");
 assert.equal(decorScale("Candle"),0.52);
 assert.equal(decorScale("Candle trio"),0.65);
 for(const kind of decorKinds.filter(k=>k!=="Candle"&&k!=="Candle trio"))assert.equal(decorScale(kind),1);
 const saved={...defaultShelfStyle,trim:"Lavender arch"};
 assert.deepEqual(cleanShelfStyle(saved),saved);
});
test("lavender arch has an isolated artwork asset and the editor and share renderer use it",async()=>{
 const {lavenderGarlandSrc}=await import("../lib/reading-shelf-style.ts");
 const {readFileSync}=await import("node:fs");
 const asset=readFileSync(new URL("../public"+lavenderGarlandSrc,import.meta.url));
 assert.equal(asset.toString("ascii",0,4),"RIFF");
 assert.equal(asset.toString("ascii",8,12),"WEBP");
 const css=readFileSync(new URL("../components/reading-bookshelf.css",import.meta.url),"utf8");
 const component=readFileSync(new URL("../components/reading-bookshelf.tsx",import.meta.url),"utf8");
 assert.ok(css.includes(lavenderGarlandSrc));
 assert.ok(component.includes("loadImage(lavenderGarlandSrc)"));
 assert.ok(component.includes("*decorScale(item.decor)"));
});
test("all 90 shelf companions have isolated beds or pads, valid crops and growing scale",async()=>{
 const {shelfPetSprite,shelfPetScale}=await import("../lib/reading-shelf-style.ts");
 const {collections,modelFor}=await import("../lib/shelflings.ts");
 const {readFileSync}=await import("node:fs");
 const sprites=[];
 for(const group of collections){
  const rows=group.models.length;
  for(const [species] of group.models){
   const model=modelFor(species);
   for(let stage=0;stage<5;stage++){
    const sprite=shelfPetSprite(model,stage);assert.ok(sprite);
    assert.equal(sprite.src,"/reading-shelf-pet-"+group.id+".webp");
    assert.ok(sprite.x>=Math.round(stage*sprite.atlasWidth/5));
    assert.ok(sprite.x+sprite.width<=Math.round((stage+1)*sprite.atlasWidth/5));
    assert.ok(sprite.y>=Math.round(model.row*sprite.atlasHeight/rows));
    assert.ok(sprite.y+sprite.height<=Math.round((model.row+1)*sprite.atlasHeight/rows));
    assert.ok(sprite.width>0&&sprite.height>0);
    sprites.push(JSON.stringify(sprite));
   }
  }
  const atlas=readFileSync(new URL("../public/reading-shelf-pet-"+group.id+".webp",import.meta.url));
  assert.equal(atlas.toString("ascii",0,4),"RIFF");assert.equal(atlas.toString("ascii",8,12),"WEBP");
 }
 assert.equal(new Set(sprites).size,90);
 for(let i=1;i<5;i++)assert.ok(shelfPetScale(i)>shelfPetScale(i-1));
 assert.ok(shelfPetScale(1,true)<shelfPetScale(1));
});

test("all ten named shelf themes use valid original assets and preserve book order, pet and other sections",async()=>{
 const {shelfThemes,applyShelfTheme,isShelfTheme,shelfSections}=await import("../lib/reading-shelf-style.ts");
 assert.deepEqual(shelfThemes.map(t=>t.name),["Coquette Corner","Lavender Haze","Golden Hour","Emerald Escape","Midnight Muse","Cream & Cozy","The Study","Midnight Club","The Garage","The Gentleman"]);
 const before=cleanShelfStyle({view:"list",lights:false,decor:[{kind:"Plant",section:"Favorites",side:"right"},{kind:"Candle",section:"Reading",side:"left"}],order:{Favorites:["a","b"],Reading:["c"]},pet:{key:"adopted",section:"Favorites",side:"left"}});
 const snapshot=structuredClone(before);
 for(const theme of shelfThemes) for(const section of shelfSections) {
  const after=applyShelfTheme(before,theme,section);
  assert.deepEqual(cleanShelfStyle(after),after);
  assert.deepEqual(before,snapshot);
  for(const k of ["order","pet","view","version"]) assert.deepEqual(after[k],before[k]);
  assert.deepEqual(after.decor.filter(d=>d.section!==section),before.decor.filter(d=>d.section!==section));
  assert.deepEqual(after.decor.filter(d=>d.section===section),[{kind:theme.decor[0],section,side:"left"},{kind:theme.decor[1],section,side:"right"}]);
  assert.equal(isShelfTheme(after,theme,section),true);
  assert.equal(isShelfTheme({...after,lights:false},theme,section),false);
  assert.equal(isShelfTheme({...after,decor:after.decor.filter(d=>d.section!==section)},theme,section),false);
  assert.deepEqual(applyShelfTheme(after,theme,section),after);
  assert.equal(isShelfTheme({...after,finish:"Walnut"},theme,section),false);
 }
});
