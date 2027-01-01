"use client";
import {useState} from "react";
import {KrewMood,KrewRooms,type Transport} from "./krew-rooms";
import {SpaceCard} from "./shelfspace";
import {blank} from "@/lib/shelfspace";
const books=[
 {id:"minx",title:"The Don’s Minx",author:"Kaiyah Vaughn",cover:""},
 {id:"defying",title:"Defying My Don",author:"Kaiyah Vaughn",cover:""},
 {id:"be-mine",title:"Be Mine",author:"Kaiyah Vaughn",cover:""},
 {id:"vixen",title:"The Capo’s Vixen",author:"Kaiyah Vaughn",cover:""}
];
const friends=[{handle:"jasmine",name:"Jasmine",accepted:true},{handle:"nia",name:"Nia",accepted:true},{handle:"imani",name:"Imani",accepted:true},{handle:"bri",name:"Bri",accepted:true}];
function makeDemo():Transport{
 let mood:{text:string;expiresAt:string|null}|null={text:"In a Book Hangover 🫠",expiresAt:null};
 type DemoRoom={id:string;name:string;bookId:string;cover:string;deadline:string|null;host:string;accepted:boolean;owner:boolean;progress:number;chapter:number;members:{handle:string;name:string;accepted:boolean;progress:number|null}[];posts:{id:string;handle:string;text:string;createdAt:string;chapter:number}[];choices:{bookId:string;votes:number;mine:boolean}[]};
 let rooms:DemoRoom[]=[{id:"messy",name:"The Messy Readers Club",bookId:"minx",cover:"Rosewood",deadline:null,host:"kaiyah",accepted:true,owner:true,progress:55,chapter:3,members:[{handle:"kaiyah",name:"Kaiyah",accepted:true,progress:55},{handle:"jasmine",name:"Jasmine",accepted:true,progress:75},{handle:"nia",name:"Nia",accepted:true,progress:55},{handle:"imani",name:"Imani",accepted:true,progress:63}],posts:[{id:"example1",handle:"jasmine",text:"Okay, is anyone else already in their feelings? 👀",createdAt:new Date().toISOString(),chapter:0},{id:"example2",handle:"nia",text:"I said one more chapter and here we are.",createdAt:new Date().toISOString(),chapter:1}],choices:[{bookId:"defying",votes:2,mine:false},{bookId:"be-mine",votes:1,mine:false}]},{id:"invited",name:"The Late Night Readers",bookId:"defying",cover:"Emerald",deadline:null,host:"bri",accepted:false,owner:false,progress:0,chapter:0,members:[{handle:"bri",name:"Bri",accepted:true,progress:12},{handle:"kaiyah",name:"Kaiyah",accepted:false,progress:null}],posts:[],choices:[]}];
 return async <T,>(action:string,args:Record<string,unknown>={})=>{
  let result:unknown;
  if(action==="mood-get")result=mood;
  else if(action==="mood-set"){mood=args.text?{text:String(args.text),expiresAt:args.day?new Date(Date.now()+86400000).toISOString():null}:null;result=mood}
  else if(action==="list")result=rooms.map(r=>({...r,members:r.accepted?r.members.filter(m=>m.accepted).length:null}));
  else if(action==="create"){const id=crypto.randomUUID();rooms.unshift({id,name:String(args.name),bookId:String(args.bookId),cover:String(args.cover),deadline:args.deadline?String(args.deadline):null,host:"kaiyah",accepted:true,owner:true,progress:0,chapter:0,members:[{handle:"kaiyah",name:"Kaiyah",accepted:true,progress:0}],posts:[],choices:[]});result={id}}
  else{
   const r=rooms.find(r=>r.id===args.id);if(!r)throw Error("Room unavailable.");
   if(action==="accept"){r.accepted=true;r.members=r.members.map(m=>m.handle==="kaiyah"?{...m,accepted:true,progress:0}:m)}
   else if(action==="leave")rooms=rooms.filter(x=>x.id!==r.id);
   else if(!r.accepted)throw Error("Accept your invitation first.");
   else if(action==="detail"){const ch=Number(args.chapter)||0;result={...r,locked:ch>r.chapter,posts:r.posts.filter(p=>p.chapter===ch&&ch<=r.chapter)}}
   else if(action==="progress"){r.progress=Number(args.progress);r.chapter=Number(args.chapter);r.members=r.members.map(m=>m.handle==="kaiyah"?{...m,progress:r.progress}:m)}
   else if(action==="post"){if(Number(args.chapter)>r.chapter)throw Error("Chapter locked.");r.posts.push({id:crypto.randomUUID(),handle:"kaiyah",text:String(args.text),createdAt:new Date().toISOString(),chapter:Number(args.chapter)})}
   else if(action==="invite"){const f=friends.find(f=>f.handle===args.handle);if(f&&!r.members.some(m=>m.handle===f.handle))r.members.push({...f,accepted:false,progress:null})}
   else if(action==="poll"){r.choices=(args.books as string[]).map(bookId=>({bookId,votes:0,mine:false}))}
   else if(action==="vote"){r.choices=r.choices.map(c=>({...c,votes:c.votes-(c.mine?1:0)+(c.bookId===args.bookId?1:0),mine:c.bookId===args.bookId}))}
   result??={ok:true};
  }
  return structuredClone(result) as T;
 };
}
export function KrewPreview(){
 const [demo]=useState(makeDemo);
 return <main className="ss" style={{padding:"1rem 1rem 4rem",maxWidth:"520px"}}><div style={{display:"flex",alignItems:"center",gap:12,marginBottom:"1rem"}}><img src="/blk-shelf-home-icon-192.png" alt="" width={56} height={56} style={{borderRadius:12}}/><div><p className="eyebrow">THE BLK SHELF</p><h2>My Shelf</h2></div></div>
 <p style={{padding:".75rem",border:"1px solid #efbd7555",borderRadius:12,marginBottom:"1rem",fontSize:".82rem"}}>Interactive preview · sample profiles and rooms. Nothing is saved to live accounts.</p>
 <SpaceCard profile={{handle:"kaiyah",card:{...blank,name:"Kaiyah",bio:"Messy books, messy characters. 🤭",genres:"Dark romance, Contemporary romance",theme:"Espresso"}}} catalog={{books,authors:[],saved:{},onBook:()=>{},onAuthor:()=>{},want:()=>{}}} kin={<><div className="kr-row" style={{fontSize:".85rem",padding:".35rem 0"}}><span>4 Krew</span><span>12 Books</span><span>2 Reviews</span></div><KrewMood session={null} own demo={demo}/></>}/>
 <KrewRooms session={null} books={books} demo={demo} demoKrew={friends}/>
 </main>;
}
