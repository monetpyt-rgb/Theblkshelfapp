"use client";

import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {readerApi} from "@/lib/reader-api-client";
import type {ReaderSession} from "@/lib/reader-auth";
import {localDay} from "@/lib/reading-goals";
import {modelFor,petAppearance,SHELFLING_CARE_CHANGED,type Shelfling,type ShelflingDashboard} from "@/lib/shelflings";
import {shelfRpc} from "./shelflings";
import {cleanShelfStyle,defaultShelfStyle,decorKinds,finishes,walls,shelfSections,orderBooks,moveBook,type ShelfSection,type ShelfStyle,type DecorKind} from "@/lib/reading-shelf-style";
import "./reading-bookshelf.css";

type Book={id:string;title:string;author:string;cover:string};
type Group={section:ShelfSection;books:Book[]};
type Item={kind:"book";book:Book}|{kind:"decor";decor:DecorKind}|{kind:"pet";pet:Shelfling};
const storageKey=(key:string)=>"blk-reading-shelf-style-v1:"+key;
const petKey=(p:Shelfling)=>p.goal_kind+"|"+p.goal_period+"|"+p.created_at;
const sectionLabel=(s:ShelfSection)=>s==="Finished"?"Read":s;
const finishColors:Record<string,[string,string,string]>={"Walnut":["#825032","#3b2215","#b37b50"],"Espresso":["#4b3329","#211612","#805b45"],"White oak":["#cfa971","#735936","#f4dcb0"],"Blush":["#b37977","#73464b","#e8b5b1"],"Black":["#393634","#12100f","#71645b"]};
const wallColors:Record<string,string>={"Warm wood":"#5a3925",Cream:"#e4d3b6",Olive:"#626841",Botanical:"#6c7650",Midnight:"#252f41"};
function bookRows(items:Item[]) {
 const rows:Item[][]=[];
 for(let i=0;i<items.length;i+=3)rows.push(items.slice(i,i+3));
 return rows;
}
function decorate(g:Group,style:ShelfStyle,pets:Shelfling[]):Item[] {
 const result:Item[]=orderBooks(g.books,style.order[g.section]).map(book=>({kind:"book",book}));
 const before:Item[]=[],after:Item[]=[];
 for(const d of style.decor.filter(x=>x.section===g.section)) (d.side==="left"?before:after).push({kind:"decor",decor:d.kind});
 const pet=style.pet&&style.pet.section===g.section?pets.find(p=>petKey(p)===style.pet?.key):undefined;
 if(pet)(style.pet!.side==="left"?before:after).push({kind:"pet",pet});
 return [...before,...result,...after];
}
function Decor({kind}:{kind:DecorKind}) {
 return <span className="rb-decor" role="img" aria-label={kind} style={{backgroundPosition:decorKinds.indexOf(kind)*25+"% 61%"}}/>;
}
function Pet({pet,clean=false}:{pet:Shelfling;clean?:boolean}) {
 const m=modelFor(pet.species),a=petAppearance(pet),[reaction,react]=useState(0);
 if(!m)return null;
 const sprite=<span className="rb-pet-sprite" style={{backgroundImage:"url('/shelfling-"+m.id+".webp')",backgroundSize:`500% ${m.rows*100}%`,backgroundPosition:`${a.modelStage*25}% ${m.rows>1?100*m.row/(m.rows-1):0}%`}}/>;
 return clean?<span className="rb-pet" role="img" aria-label={pet.name}>{sprite}</span>:<button className="rb-pet" type="button" aria-label={"Pet "+pet.name} title={"Pet "+pet.name} onClick={()=>react(v=>v+1)}>{sprite}{reaction>0&&<span key={reaction} className="rb-pet-heart" aria-hidden="true">♥</span>}<span className="rb-pet-name">{pet.name}</span></button>;
}
function Scene({groups,style,pets,onBook,clean=false}:{groups:Group[];style:ShelfStyle;pets:Shelfling[];onBook:(book:Book)=>void;clean?:boolean}) {
 const palette=finishColors[style.finish];
 const vars={"--rb-wood":palette[0],"--rb-shadow":palette[1],"--rb-edge":palette[2],"--rb-wall":wallColors[style.wall]} as CSSProperties;
 return <div className="rb-case" data-wall={style.wall} style={vars}>
  {groups.map(g=>{
   const items=decorate(g,style,pets);
   return <section key={g.section} className="rb-room" aria-label={sectionLabel(g.section)}>
    <h3>{sectionLabel(g.section)} <span>{g.books.length}</span></h3>
    {(items.length?bookRows(items):[[]]).map((row,i)=><div className="rb-level" key={i}><div className="rb-row">
     {!row.length?<p className="rb-empty">Your next favorite belongs here.</p>:row.map((item,j)=>item.kind==="book"?<button key={item.book.id} className="rb-book" type="button" tabIndex={clean?-1:0} disabled={clean} data-book-open={item.book.id} onClick={()=>onBook(item.book)} aria-label={"Open "+item.book.title+" by "+item.book.author} title={item.book.title+" · "+item.book.author}><img src={item.book.cover} alt={item.book.title} loading="lazy" onError={e=>{e.currentTarget.style.display="none";e.currentTarget.parentElement?.classList.add("rb-missing");}}/><span>{item.book.title}<small>{item.book.author}</small></span></button>:item.kind==="decor"?<div className="rb-prop" key={"decor"+j}><Decor kind={item.decor}/></div>:<div className="rb-prop" key={petKey(item.pet)}><Pet pet={item.pet} clean={clean}/></div>)}
    </div><div className="rb-board" role="presentation">{style.lights&&<div className="rb-lights" aria-hidden="true">{Array.from({length:10},(_,k)=><i key={k}/>)}</div>}</div></div>)}
   </section>;
  })}
 </div>;
}

function loadImage(src:string):Promise<HTMLImageElement> {
 return new Promise((resolve,reject)=>{const image=new Image();image.crossOrigin="anonymous";image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("A cover could not be loaded for an image export."));image.src=src;});
}
function fit(ctx:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number,sx=0,sy=0,sw=img.naturalWidth,sh=img.naturalHeight) {
 const scale=Math.min(w/sw,h/sh),dw=sw*scale,dh=sh*scale;
 ctx.drawImage(img,sx,sy,sw,sh,x+(w-dw)/2,y+h-dh,dw,dh);
}
async function shelfImage(groups:Group[],style:ShelfStyle,pets:Shelfling[]) {
 const content=groups.map(g=>({g,rows:bookRows(decorate(g,style,pets))}));
 const rowCount=content.reduce((sum,g)=>sum+Math.max(1,g.rows.length),0);
 if(rowCount>20)throw Error("This shelf is too tall for one picture. Choose a single category or use screenshot mode.");
 const canvas=document.createElement("canvas");canvas.width=960;canvas.height=124+content.length*64+rowCount*350;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image export is unavailable on this device.");
 const wood=finishColors[style.finish];
 ctx.fillStyle=wood[1];ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle="#f6eadc";ctx.font="bold 38px Georgia";ctx.textAlign="center";ctx.fillText("MY READING SHELF",480,54);
 ctx.font="19px system-ui";ctx.fillText("THE BLK SHELF",480,88);
 const sprite=style.decor.length?await loadImage("/reading-shelf-decor.png"):null;
 let y=110;
 for(const {g,rows} of content){
  ctx.fillStyle="#f6eadc";ctx.font="bold 28px Georgia";ctx.fillText(sectionLabel(g.section)+" · "+g.books.length,480,y+40);y+=64;
  for(const row of (rows.length?rows:[[]])){
   ctx.fillStyle=wallColors[style.wall];ctx.fillRect(28,y,904,310);
   const shade=ctx.createLinearGradient(28,y,28,y+310);shade.addColorStop(0,"#0006");shade.addColorStop(.25,"#0000");shade.addColorStop(1,"#0004");ctx.fillStyle=shade;ctx.fillRect(28,y,904,310);
   for(let i=0;i<row.length;i++){
    const item=row[i],x=58+i*286;
    if(item.kind==="book"){const img=await loadImage(item.book.cover);ctx.save();ctx.shadowColor="#0009";ctx.shadowBlur=11;ctx.shadowOffsetX=4;fit(ctx,img,x,y+20,248,290);ctx.restore();}
    else if(item.kind==="decor"&&sprite){const sw=sprite.naturalWidth/5;fit(ctx,sprite,x,y+50,248,260,decorKinds.indexOf(item.decor)*sw,0,sw,sprite.naturalHeight);}
    else if(item.kind==="pet"){const m=modelFor(item.pet.species),a=petAppearance(item.pet);if(m){const img=await loadImage("/shelfling-"+m.id+".webp");const sw=img.naturalWidth/5,sh=img.naturalHeight/m.rows;fit(ctx,img,x,y+65,248,245,a.modelStage*sw,m.row*sh,sw,sh);}}
   }
   const board=ctx.createLinearGradient(0,y+310,0,y+350);board.addColorStop(0,wood[2]);board.addColorStop(.24,wood[0]);board.addColorStop(1,wood[1]);ctx.fillStyle=board;ctx.fillRect(20,y+310,920,40);
   if(style.lights){ctx.fillStyle="#ffe1a3";ctx.shadowColor="#ffc356";ctx.shadowBlur=15;for(let i=0;i<12;i++){ctx.beginPath();ctx.arc(55+i*77,y+326+(i%2)*7,5,0,Math.PI*2);ctx.fill();}ctx.shadowBlur=0;}
   y+=350;
  }
 }
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Could not create your picture.")),"image/png"));
}

export function ReadingBookshelf({groups,session,onBook,ordinary,onDiscover}:{groups:Group[];session:ReaderSession|null;onBook:(book:Book)=>void;ordinary:ReactNode;onDiscover:()=>void}){
 const key=storageKey(session?.user.id||"guest"),[style,setStyle]=useState<ShelfStyle>(defaultShelfStyle),[draft,setDraft]=useState<ShelfStyle>(defaultShelfStyle);
 const [ready,setReady]=useState(false),[editor,setEditor]=useState(false),[share,setShare]=useState(false),[tab,setTab]=useState("Finish"),[group,setGroup]=useState<ShelfSection>("Favorites"),[shareGroup,setShareGroup]=useState<ShelfSection|"all">("all");
 const [pets,setPets]=useState<Shelfling[]>([]),[petIssue,setPetIssue]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[exporting,setExporting]=useState(false);
 const changed=useRef(false), dragged=useRef<string|null>(null);
 const visibleGroups=useMemo(()=>groups.filter(g=>g.books.length||style.decor.some(d=>d.section===g.section)||style.pet?.section===g.section),[groups,style]);
 useEffect(()=>{
  let active=true;changed.current=false;setReady(false);setNotice("");
  let local:ShelfStyle=defaultShelfStyle;try{const saved=localStorage.getItem(key);if(saved)local=cleanShelfStyle(JSON.parse(saved));}catch{}
  setStyle(local);
  if(!session)setReady(true);
  if(session)readerApi<{style:ShelfStyle|null}>("/api/reading-shelf-style",session).then(({style:remote})=>{
   if(active&&remote&&!changed.current){const next=cleanShelfStyle(remote);setStyle(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{}}
  }).catch(()=>{}).finally(()=>{if(active)setReady(true);});
  return()=>{active=false};
 },[key,session?.access_token]);
 useEffect(()=>{
  let active=true;setPets([]);setPetIssue("");
  if(!session)return;
  const refresh=()=>{shelfRpc<ShelflingDashboard>(session,"blk_shelfling_dashboard",{p_author:"",p_day:localDay()}).then(data=>{if(active){setPets(data.pets);setPetIssue("");}}).catch(()=>{if(active)setPetIssue("Your Shelflings couldn't load. Try reopening this screen.");});};
  refresh();window.addEventListener(SHELFLING_CARE_CHANGED,refresh);window.addEventListener("focus",refresh);
  return()=>{active=false;window.removeEventListener(SHELFLING_CARE_CHANGED,refresh);window.removeEventListener("focus",refresh)};
 },[session?.access_token]);
 async function save(next:ShelfStyle,close=false){
  changed.current=true;setBusy(true);const cleaned=cleanShelfStyle(next);setStyle(cleaned);
  let localSaved=false;try{localStorage.setItem(key,JSON.stringify(cleaned));localSaved=true;}catch{}
  if(session)try{await readerApi("/api/reading-shelf-style",session,"PUT",{style:cleaned});setNotice("Shelf style saved to your account.");}
   catch{setNotice(localSaved?"Style saved on this device. Account sync is unavailable.":"Couldn't save your style. Your current changes are still visible.");}
  else setNotice(localSaved?"Style saved on this device.":"Couldn't save your style. Your current changes are still visible.");
  setBusy(false);if(close)setEditor(false);
 }
 function edit(changes:Partial<ShelfStyle>){setDraft(d=>({...d,...changes}));}
 const currentGroup=groups.find(g=>g.section===group);
 const ordered=orderBooks(currentGroup?.books||[],draft.order[group]);
 function reorder(from:string,to:string){setDraft(d=>({...d,order:{...d.order,[group]:moveBook(ordered.map(b=>b.id),from,to)}}));}
 function addDecor(kind:DecorKind){setDraft(d=>({...d,decor:[...d.decor.filter(item=>!(item.kind===kind&&item.section===group)),{kind,section:group,side:"right" as const}].slice(0,12)}));}
 function toggleDecor(kind:DecorKind){if(draft.decor.some(d=>d.kind===kind&&d.section===group))edit({decor:draft.decor.filter(d=>!(d.kind===kind&&d.section===group))});else addDecor(kind);}
 const displayGroups=visibleGroups.length?visibleGroups:groups.filter(g=>g.section==="Want to Read");
 const shareGroups=shareGroup==="all"?displayGroups:groups.filter(g=>g.section===shareGroup);
 async function exportPicture(){
  setExporting(true);setNotice("");
  try{const blob=await shelfImage(shareGroups,style,pets),file=new File([blob],"My-BLK-Shelf.png",{type:"image/png"});
   if(navigator.canShare?.({files:[file]})&&navigator.share)await navigator.share({files:[file],title:"My Reading Shelf"});
   else{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch(e){if(!(e instanceof Error&&e.name==="AbortError"))setNotice("Image export isn't available for all of these covers. You can still take a screenshot of the clean shelf.");}
  finally{setExporting(false);}
 }
 if(!ready)return ordinary;
 return <div className="rb-root">
  <div className="rb-toolbar"><div className="rb-switch" role="group" aria-label="Reading shelf view"><button type="button" disabled={busy} aria-pressed={style.view==="shelf"} onClick={()=>void save({...style,view:"shelf"})}>Bookshelf</button><button type="button" disabled={busy} aria-pressed={style.view==="list"} onClick={()=>void save({...style,view:"list"})}>List</button></div><div className="rb-actions"><button type="button" className="rb-subtle" onClick={()=>{changed.current=true;setDraft(style);setEditor(true);setTab("Finish");}} disabled={busy}>Style shelf</button><button type="button" className="rb-subtle" onClick={()=>{setNotice("");setShare(true);}}>Share</button></div></div>
  {notice&&!share&&<p className="rb-notice" role="status">{notice}</p>}
  {style.view==="list"?ordinary:<><Scene groups={displayGroups} style={style} pets={pets} onBook={onBook}/>{!groups.some(g=>g.books.length)&&<button className="rb-main" type="button" onClick={onDiscover}>Discover books</button>}</>}
  <Dialog open={editor} onOpenChange={open=>{if(!busy)setEditor(open);}}>
   <DialogContent className="rb-dialog">
    <DialogHeader><DialogTitle>Style Your Shelf</DialogTitle><DialogDescription>Make your reading corner yours. Your actual books and reading statuses stay the same.</DialogDescription></DialogHeader>
    <div className="rb-preview"><Scene groups={groups.filter(g=>g.section===group).map(g=>({...g,books:g.books.slice(0,3)}))} style={draft} pets={pets} onBook={()=>{}} clean/></div>
    <div className="rb-tabs" role="group" aria-label="Shelf customization">{["Finish","Wall","Decor","Shelfling","Layout"].map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div className="rb-editor-content">
     <label className="rb-select">Shelf section<select value={group} onChange={e=>setGroup(e.target.value as ShelfSection)}>{shelfSections.map(s=><option key={s} value={s}>{sectionLabel(s)}</option>)}</select></label>
     {tab==="Finish"&&<div className="rb-swatches">{finishes.map(f=><button key={f} type="button" aria-pressed={draft.finish===f} onClick={()=>edit({finish:f})}><span className="rb-finish" style={{background:`linear-gradient(130deg,${finishColors[f][2]},${finishColors[f][0]},${finishColors[f][1]})`}}/>{f}</button>)}</div>}
     {tab==="Wall"&&<div className="rb-swatches">{walls.map(w=><button key={w} type="button" aria-pressed={draft.wall===w} onClick={()=>edit({wall:w})}><span className="rb-wall-swatch" style={{backgroundColor:wallColors[w]}} data-wall={w}/>{w}</button>)}</div>}
     {tab==="Decor"&&<><div className="rb-swatches rb-decor-picker">{decorKinds.map(d=><button key={d} type="button" aria-pressed={draft.decor.some(x=>x.kind===d&&x.section===group)} onClick={()=>toggleDecor(d)}><Decor kind={d}/>{d}</button>)}</div><label className="rb-check"><input type="checkbox" checked={draft.lights} onChange={e=>edit({lights:e.target.checked})}/> Fairy lights on shelves</label>{draft.decor.filter(d=>d.section===group).map(d=><div className="rb-place" key={d.kind}><span>{d.kind}</span><button type="button" aria-pressed={d.side==="left"} onClick={()=>edit({decor:draft.decor.map(p=>p===d?{...p,side:"left"}:p)})}>Left</button><button type="button" aria-pressed={d.side==="right"} onClick={()=>edit({decor:draft.decor.map(p=>p===d?{...p,side:"right"}:p)})}>Right</button></div>)}</>}
     {tab==="Shelfling"&&<>{pets.length?<><div className="rb-pet-picker">{pets.map(p=><div className="rb-pet-choice" key={petKey(p)}><Pet pet={p} clean/><button type="button" aria-pressed={draft.pet?.key===petKey(p)&&draft.pet.section===group} onClick={()=>edit({pet:{key:petKey(p),section:group,side:"right"}})}>{p.name} — place here</button></div>)}</div>{draft.pet&&<div className="rb-place"><span>Placement</span><button type="button" aria-pressed={draft.pet.side==="left"} onClick={()=>edit({pet:{...draft.pet!,side:"left"}})}>Left</button><button type="button" aria-pressed={draft.pet.side==="right"} onClick={()=>edit({pet:{...draft.pet!,side:"right"}})}>Right</button><button type="button" onClick={()=>edit({pet:null})}>Remove from shelf</button></div>}</>:<p>{petIssue||"Adopt a Shelfling from your reading goals in My Shelf, then choose it here. No new pet will be created."}</p>}</>}
     {tab==="Layout"&&<><p>Drag books or use the arrows to rearrange this section.</p><div className="rb-orders">{ordered.map((b,i)=><div key={b.id} className="rb-order" draggable onDragStart={()=>{dragged.current=b.id;}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragged.current)reorder(dragged.current,b.id);dragged.current=null;}}><img src={b.cover} alt=""/><span>{b.title}</span><button type="button" aria-label={"Move "+b.title+" up"} disabled={i===0} onClick={()=>reorder(b.id,ordered[i-1].id)}>↑</button><button type="button" aria-label={"Move "+b.title+" down"} disabled={i===ordered.length-1} onClick={()=>reorder(b.id,ordered[i+1].id)}>↓</button></div>)}</div>{!ordered.length&&<p>No books in this section yet.</p>}</>}
    </div>
    <button type="button" className="rb-main" disabled={busy} onClick={()=>void save({...draft,view:"shelf"},true)}>{busy?"Saving…":"Save changes"}</button>
   </DialogContent>
  </Dialog>
  <Dialog open={share} onOpenChange={setShare}><DialogContent className="rb-dialog rb-share-dialog">
   <DialogHeader><DialogTitle>Share your shelf</DialogTitle><DialogDescription>Choose what to show. Your shelf stays private unless you choose to share the picture.</DialogDescription></DialogHeader>
   <label className="rb-select">Show<select value={shareGroup} onChange={e=>setShareGroup(e.target.value as ShelfSection|"all")}><option value="all">All shelves</option>{shelfSections.map(s=><option value={s} key={s}>{sectionLabel(s)}</option>)}</select></label>
   <div className="rb-share-area"><h2>My Reading Shelf</h2><small>THE BLK SHELF</small><Scene groups={shareGroups} style={style} pets={pets} onBook={()=>{}} clean/></div>
   <button type="button" className="rb-main" disabled={exporting} onClick={()=>void exportPicture()}>{exporting?"Making your picture…":"Share or save picture"}</button>
   <p role="status" className="rb-notice">{notice||"You can also screenshot the preview."}</p>
  </DialogContent></Dialog>
 </div>;
}
