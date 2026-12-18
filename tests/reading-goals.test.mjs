import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const source=readFileSync(new URL("../lib/reading-goals.ts",import.meta.url),"utf8");
const {readingSummary,safeGoals,emptyGoals,validDay}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
const books=[
  {id:"old",authorId:"a",author:"Author A",title:"Old"},
  {id:"a",authorId:"a",author:"Author A",title:"New"},
  {id:"b",authorId:"b",author:"Author B",title:"B"},
  {id:"b2",authorId:"b",author:"Author B",title:"B2"},
  {id:"c",authorId:"c",author:"Author C",title:"C"},
  {id:"d",authorId:"d",author:"Author D",title:"D"},
];
test("month/year progress uses actual unique dates; new authors count first known completions only",()=>{
  const summary=readingSummary({goals:emptyGoals,completions:[
    {bookId:"old",completedOn:"2025-11-15"},
    {bookId:"a",completedOn:"2026-12-01"},
    {bookId:"b",completedOn:"2026-12-03"},
    {bookId:"b2",completedOn:"2026-12-12"},
    {bookId:"b",completedOn:"2026-12-03"},
    {bookId:"c",completedOn:"2026-01-01"},
    {bookId:"d",completedOn:null},
  ]},books,"2026-12-17");
  assert.equal(summary.monthlyBooks,3);
  assert.equal(summary.yearlyBooks,4);
  assert.equal(summary.monthlyAuthors,1);
  assert.equal(summary.yearlyAuthors,2);
  assert.equal(summary.undatedBooks,1);
  assert.deepEqual(summary.topAuthors.slice(0,2),[{name:"Author A",count:2},{name:"Author B",count:2}]);
});
test("unknown older reading dates never incorrectly count authors as newly discovered",()=>{
  const s=readingSummary({goals:emptyGoals,completions:[{bookId:"old",completedOn:null},{bookId:"a",completedOn:"2026-12-03"}]},books,"2026-12-17");
  assert.equal(s.monthlyBooks,1);assert.equal(s.monthlyAuthors,0);assert.equal(s.topAuthors[0].count,2);
});
test("goal sharing is explicitly boolean and targets validate; unknown fields discarded",()=>{
  assert.equal(safeGoals(emptyGoals).shared,false);
  assert.equal(safeGoals({...emptyGoals,shared:true,monthlyBooks:10}).shared,true);
  for(const val of [-1,1.5,Infinity,"10",1001]) assert.throws(()=>safeGoals({...emptyGoals,monthlyBooks:val}));
  assert.throws(()=>safeGoals({...emptyGoals,shared:"true"}));
  assert.equal(safeGoals({...emptyGoals,secret:"not public"}).secret,undefined);
  assert.equal(validDay("2026-02-30","2026-12-17"),false);
  assert.equal(validDay("2026-12-18","2026-12-17"),false);
  assert.equal(validDay("2026-12-17","2026-12-17"),true);
});
