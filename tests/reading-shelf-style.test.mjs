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
