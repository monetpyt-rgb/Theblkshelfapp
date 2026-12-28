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
