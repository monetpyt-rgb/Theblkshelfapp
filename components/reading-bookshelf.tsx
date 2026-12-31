"use client";

import {Share2} from "lucide-react";
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {readerApi} from "@/lib/reader-api-client";
import type {ReaderSession} from "@/lib/reader-auth";
import {localDay} from "@/lib/reading-goals";
import {modelFor,petAppearance,SHELFLING_CARE_CHANGED,type Shelfling,type ShelflingDashboard} from "@/lib/shelflings";
import {Shelflings,shelfRpc} from "./shelflings";
import {cleanShelfStyle,defaultShelfStyle,decorKinds,decorLimit,decorSprite,decorScale,lavenderGarlandSrc,shelfPetSprite,shelfPetScale,wallTexture,finishes,walls,trims,lightStyles,shelfThemes,applyShelfTheme,isShelfTheme,shelfSections,orderBooks,moveBook,type ShelfSection,type ShelfStyle,type ShelfTheme,type DecorKind} from "@/lib/reading-shelf-style";
import "./reading-bookshelf.css";

type Book={id:string;title:string;author:string;cover:string};
type Group={section:ShelfSection;books:Book[]};
type Item={kind:"book";book:Book}|{kind:"decor";decor:DecorKind}|{kind:"pet";pet:Shelfling};
const storageKey=(key:string)=>"blk-reading-shelf-style-v1:"+key;
const petKey=(p:Shelfling)=>p.goal_kind+"|"+p.goal_period+"|"+p.created_at;
const sectionLabel=(s:ShelfSection)=>s==="Finished"?"Read":s;
const finishColors:Record<ShelfStyle["finish"],[string,string,string]>={"Walnut":["#825032","#3b2215","#b37b50"],"Espresso":["#4b3329","#211612","#805b45"],"White oak":["#cfa971","#735936","#f4dcb0"],"Blush":["#b37977","#73464b","#e8b5b1"],"Black":["#393634","#12100f","#71645b"],"Rose satin":["#c78791","#8d4c60","#f8c9ce"],"Lilac":["#a18aba","#5f4779","#d8c3e8"],"Honey oak":["#b87b3e","#69401e","#efc68b"],"Emerald":["#315845","#142d28","#67866b"],"Midnight plum":["#49334d","#221425","#87678c"],"Ivory":["#d8c4a7","#8b765f","#fff0d4"],"Cognac walnut":["#653720","#27150e","#b0784b"],"Graphite":["#303436","#101418","#727d85"],"Industrial oak":["#795039","#2c201a","#ac8056"],"Deep forest":["#253a2e","#14251b","#536e53"]};
const wallColors:Record<ShelfStyle["wall"],string>={"Warm wood":"#5a3925",Cream:"#e4d3b6",Olive:"#626841",Botanical:"#6c7650",Midnight:"#252f41","Rose floral":"#d4a6a1","Lavender floral":"#aaa2c3","Amber weave":"#a77846","Tropical leaves":"#294e3c","Starry sky":"#211d37","Natural linen":"#d7c7ab","Cognac leather":"#855332","Slate concrete":"#283847","Red brick":"#80412f","Sand linen":"#d3b48a"};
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
 const sprite=decorSprite(kind);
 const positionX=sprite.x*100/(sprite.atlasWidth-sprite.width);
 const positionY=sprite.y*100/(sprite.atlasHeight-sprite.height);
 const ratio=sprite.width/sprite.height;
 return <span className="rb-decor" role="img" aria-label={kind} style={{backgroundImage:`url("${sprite.src}")`,backgroundSize:`${sprite.atlasWidth*100/sprite.width}% ${sprite.atlasHeight*100/sprite.height}%`,backgroundPosition:`${positionX}% ${positionY}%`,aspectRatio:ratio,"--rb-decor-ratio":ratio,"--rb-decor-scale":decorScale(kind),"--rb-decor-overhang":`${sprite.overhang*100/sprite.height}%`} as CSSProperties}/>;
}
function ThemeSample({theme}:{theme:ShelfTheme}) {
 const palette=finishColors[theme.finish];
 const vars={"--rb-wood":palette[0],"--rb-shadow":palette[1],"--rb-edge":palette[2],backgroundColor:palette[0],border:"3px solid "+palette[1],borderRadius:7,display:"block",width:"100%",overflow:"hidden",padding:3} as CSSProperties;
 return <span aria-hidden="true" data-lights={theme.lightStyle} style={vars}>
  <span className="rb-trim-sample" data-trim={theme.trim} style={{height:23,marginTop:0}}><span/></span>
  <span className="rb-wall-swatch" data-wall={theme.wall} style={{backgroundColor:wallColors[theme.wall],display:"flex",alignItems:"flex-end",justifyContent:"space-evenly",gap:4,height:57,borderRadius:0,paddingInline:4}}>
   {theme.decor.map(d=><span key={d} style={{display:"block",width:"38%",maxWidth:39}}><Decor kind={d}/></span>)}
  </span>
  <span className="rb-board" style={{display:"block",height:13,margin:0}}><span className="rb-lights">{Array.from({length:4},(_,i)=><i key={i}/>)}</span></span>
 </span>;
}
function Pet({pet,clean=false,onCare}:{pet:Shelfling;clean?:boolean;onCare?:(pet:Shelfling)=>void}) {
 const m=modelFor(pet.species),a=petAppearance(pet),[reaction,react]=useState(0);
 if(!m)return null;
 const art=shelfPetSprite(m,a.modelStage);if(!art)return null;
 const ratio=art.width/art.height;
 const vars={"--rb-pet-ratio":ratio,"--rb-pet-scale":shelfPetScale(a.modelStage,a.mini)} as CSSProperties;
 const sprite=<span className="rb-pet-sprite" aria-hidden="true" style={{backgroundImage:`url("${art.src}")`,backgroundSize:`${art.atlasWidth*100/art.width}% ${art.atlasHeight*100/art.height}%`,backgroundPosition:`${art.x*100/(art.atlasWidth-art.width)}% ${art.y*100/(art.atlasHeight-art.height)}%`}}/>;
 return clean?<span className="rb-pet" style={vars} role="img" aria-label={pet.name}>{sprite}</span>:<button className="rb-pet" style={vars} type="button" aria-label={"Care for "+pet.name} title={"Care for "+pet.name} onClick={()=>{if(onCare)onCare(pet);else react(v=>v+1);}}>{sprite}{reaction>0&&<span key={reaction} className="rb-pet-heart" aria-hidden="true">♥</span>}</button>;
}
function Scene({groups,style,pets,onBook,onShareBook,onCare,clean=false}:{groups:Group[];style:ShelfStyle;pets:Shelfling[];onBook:(book:Book)=>void;onShareBook?:(book:Book)=>void;onCare?:(pet:Shelfling)=>void;clean?:boolean}) {
 const palette=finishColors[style.finish];
 const vars={"--rb-wood":palette[0],"--rb-shadow":palette[1],"--rb-edge":palette[2],"--rb-wall":wallColors[style.wall]} as CSSProperties;
 return <div className="rb-case" data-wall={style.wall} data-finish={style.finish} data-trim={style.trim} data-lights={style.lightStyle} style={vars}>
  {style.trim!=="Classic"&&<div className="rb-crown" data-trim={style.trim} aria-hidden="true"><span/></div>}
  {groups.map(g=>{
   const items=decorate(g,style,pets);
   return <section key={g.section} className="rb-room" aria-label={sectionLabel(g.section)}>
    <h3>{sectionLabel(g.section)} <span>{g.books.length}</span></h3>
    {(items.length?bookRows(items):[[]]).map((row,i)=><div className="rb-level" key={i}><div className="rb-row">
     {!row.length?<p className="rb-empty">Your next favorite belongs here.</p>:row.map((item,j)=>item.kind==="book"?<div className="rb-book-wrap" key={item.book.id}><button className="rb-book" type="button" tabIndex={clean?-1:0} disabled={clean} data-book-open={item.book.id} onClick={()=>onBook(item.book)} aria-label={"Open "+item.book.title+" by "+item.book.author} title={item.book.title+" · "+item.book.author}><img src={item.book.cover} alt={item.book.title} loading="lazy" onError={e=>{e.currentTarget.style.display="none";e.currentTarget.parentElement?.classList.add("rb-missing");}}/><span>{item.book.title}<small>{item.book.author}</small></span></button>{!clean&&onShareBook&&<button className="rb-book-share" type="button" aria-label={`Share ${item.book.title}`} title="Share book" onClick={()=>onShareBook(item.book)}><Share2 size={16} aria-hidden="true"/></button>}</div>:item.kind==="decor"?<div className="rb-prop" key={"decor"+j}><Decor kind={item.decor}/></div>:<div className="rb-prop" key={petKey(item.pet)}><Pet pet={item.pet} clean={clean} onCare={onCare}/></div>)}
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

function paintWall(ctx:CanvasRenderingContext2D,wall:ShelfStyle["wall"],x:number,y:number,w:number,h:number) {
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
 ctx.fillStyle=wallColors[wall];ctx.fillRect(x,y,w,h);
 if(wall==="Starry sky"){ctx.fillStyle="#e9d5a8";for(let i=0;i<80;i++){const a=x+(i*97+17)%w,b=y+(i*43+8)%h;ctx.beginPath();ctx.arc(a,b,i%13===0?2:0.9,0,Math.PI*2);ctx.fill();}}
 if(wall==="Amber weave"||wall==="Natural linen"||wall==="Warm wood"){
  ctx.strokeStyle=wall==="Amber weave"?"#f3d5a74b":"#fff3";ctx.lineWidth=wall==="Amber weave"?2:1;
  const step=wall==="Natural linen"?8:16;for(let a=0;a<w;a+=step){ctx.beginPath();ctx.moveTo(x+a,y);ctx.lineTo(x+a,y+h);ctx.stroke();}
  if(wall!=="Warm wood")for(let b=0;b<h;b+=step){ctx.beginPath();ctx.moveTo(x,y+b);ctx.lineTo(x+w,y+b);ctx.stroke();}
 }
 if(["Rose floral","Lavender floral","Tropical leaves","Botanical"].includes(wall)){
  const tropical=wall==="Tropical leaves"||wall==="Botanical";
  for(let b=15;b<h;b+=65)for(let a=25;a<w;a+=76){const cx=x+a+(Math.floor(b/65)%2)*20,cy=y+b;
   ctx.fillStyle=tropical?"#7c986c77":wall==="Rose floral"?"#a75e7290":"#6f5d9b90";
   for(let k=0;k<(tropical?2:5);k++){ctx.save();ctx.translate(cx,cy);ctx.rotate(k*Math.PI*(tropical?1:0.4)+0.3);ctx.beginPath();ctx.ellipse(0,tropical?9:8,tropical?7:5,tropical?19:7,0,0,Math.PI*2);ctx.fill();ctx.restore();}
   if(!tropical){ctx.fillStyle="#efdfb3aa";ctx.beginPath();ctx.arc(cx,cy,3,0,Math.PI*2);ctx.fill();}
  }
 }
 ctx.restore();
}
function paintTrim(ctx:CanvasRenderingContext2D,style:ShelfStyle,wood:[string,string,string],x:number,y:number,w:number,h:number) {
 ctx.save();const fill=ctx.createLinearGradient(0,y,0,y+h);fill.addColorStop(0,wood[2]);fill.addColorStop(.2,wood[0]);fill.addColorStop(1,wood[1]);ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,[24,24,8,8]);ctx.fill();
 ctx.strokeStyle=style.trim==="Gold inlay"||style.trim==="Celestial"?"#dbbb75":style.trim==="Pearl ribbon"?"#f6e8db":wood[2];ctx.lineWidth=4;ctx.stroke();
 if(["Antique brass","Brushed steel","Industrial rivets","Heritage frame"].includes(style.trim)){
  ctx.strokeStyle=style.trim==="Brushed steel"||style.trim==="Industrial rivets"?"#8e9aa1":style.trim==="Heritage frame"?"#caa367":"#ab7847";
  ctx.lineWidth=5;ctx.strokeRect(x+3,y+3,w-6,h-6);
  if(style.trim==="Heritage frame"){ctx.lineWidth=1.5;ctx.strokeRect(x+12,y+11,w-24,h-22);}
  if(style.trim==="Industrial rivets"){ctx.fillStyle="#aeb3b5";for(const x2 of [x+16,x+w-16])for(const y2 of [y+15,y+h-15]){ctx.beginPath();ctx.arc(x2,y2,4,0,Math.PI*2);ctx.fill();}}
 }
 if(style.trim==="Pearl ribbon"){ctx.fillStyle="#fff2df";for(let i=0;i<31;i++){ctx.beginPath();ctx.arc(x+15+i*(w-30)/30,y+12,3.5,0,Math.PI*2);ctx.fill();}}
 if(style.trim==="Rattan"){ctx.strokeStyle="#f3d0a0";ctx.lineWidth=2;for(let i=15;i<w-8;i+=19){ctx.beginPath();ctx.moveTo(x+i,y+9);ctx.lineTo(x+i+16,y+h-9);ctx.stroke();ctx.beginPath();ctx.moveTo(x+i+16,y+9);ctx.lineTo(x+i,y+h-9);ctx.stroke();}}
 if(style.trim==="Celestial"){for(let i=0;i<5;i++)paintLight(ctx,"Golden stars",x+w*(i+1)/6,y+h/2);}
 ctx.restore();
}
function paintStrip(ctx:CanvasRenderingContext2D,style:ShelfStyle["lightStyle"],x:number,y:number,w:number){
 ctx.save();ctx.strokeStyle=style==="Cool blue strip"?"#9bdfff":"#ffe7b6";ctx.shadowColor=style==="Cool blue strip"?"#49a9ff":"#efb452";ctx.shadowBlur=18;ctx.lineWidth=5;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+w,y);ctx.stroke();ctx.restore();
}
function paintLight(ctx:CanvasRenderingContext2D,style:ShelfStyle["lightStyle"],x:number,y:number){
 ctx.save();ctx.translate(x,y);ctx.fillStyle=style==="Pink hearts"?"#ffc2d7":style==="Pearl globes"?"#fff6e5":style==="Vintage amber"?"#ffb15c":"#ffe1a3";ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=13;ctx.beginPath();
 if(style==="Golden stars"){for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,r=i%2?3:7;if(i===0)ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);else ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}ctx.closePath();}
 else if(style==="Pink hearts"){ctx.moveTo(0,7);ctx.bezierCurveTo(-15,-2,-6,-11,0,-4);ctx.bezierCurveTo(6,-11,15,-2,0,7);}
 else if(style==="Vintage amber")ctx.roundRect(-4,-7,8,14,3);
 else ctx.arc(0,0,style==="Pearl globes"?7:5,0,Math.PI*2);
 ctx.fill();ctx.restore();
}

async function shelfImage(groups:Group[],style:ShelfStyle,pets:Shelfling[]) {
 const content=groups.map(g=>({g,rows:bookRows(decorate(g,style,pets))}));
 const rowCount=content.reduce((sum,g)=>sum+Math.max(1,g.rows.length),0);
 if(rowCount>20)throw Error("This shelf is too tall for one picture. Choose a single category or use screenshot mode.");
 const trimHeight=style.trim==="Classic"?0:style.trim==="Lavender arch"?240:70;
 const canvas=document.createElement("canvas");canvas.width=960;canvas.height=124+trimHeight+content.length*64+rowCount*350;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image export is unavailable on this device.");
 const wood=finishColors[style.finish];
 ctx.fillStyle=wood[1];ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle="#f6eadc";ctx.font="bold 38px Georgia";ctx.textAlign="center";ctx.fillText("MY READING SHELF",480,54);
 ctx.font="19px system-ui";ctx.fillText("THE BLK SHELF",480,88);
 const spriteSources=[...new Set(style.decor.map(d=>decorSprite(d.kind).src))];
 const sprites=new Map(await Promise.all(spriteSources.map(async src=>[src,await loadImage(src)] as const)));
 const texture=wallTexture(style.wall),wallAtlas=texture?await loadImage(texture.src).catch(()=>null):null;
 let y=110;
 if(style.trim!=="Classic"){
  if(style.trim==="Lavender arch"){
   paintTrim(ctx,style,wood,36,y+9,888,92);
   const garland=await loadImage(lavenderGarlandSrc);
   ctx.drawImage(garland,20,y,920,trimHeight-10);
  }else paintTrim(ctx,style,wood,20,y,920,60);
  y+=trimHeight;
 }
 for(const {g,rows} of content){
  ctx.fillStyle="#f6eadc";ctx.font="bold 28px Georgia";ctx.fillText(sectionLabel(g.section)+" · "+g.books.length,480,y+40);y+=64;
  for(const row of (rows.length?rows:[[]])){
   if(wallAtlas&&texture){const sw=wallAtlas.naturalWidth/texture.cols,sh=wallAtlas.naturalHeight/texture.rows;ctx.drawImage(wallAtlas,texture.col*sw,texture.row*sh,sw,sh,28,y,904,310);}else paintWall(ctx,style.wall,28,y,904,310);
   const shade=ctx.createLinearGradient(28,y,28,y+310);shade.addColorStop(0,"#0006");shade.addColorStop(.25,"#0000");shade.addColorStop(1,"#0004");ctx.fillStyle=shade;ctx.fillRect(28,y,904,310);
   for(let i=0;i<row.length;i++){
    const item=row[i],x=58+i*286;
    if(item.kind==="book"){const img=await loadImage(item.book.cover);ctx.save();ctx.shadowColor="#0009";ctx.shadowBlur=11;ctx.shadowOffsetX=4;fit(ctx,img,x,y+20,248,290);ctx.restore();}
    else if(item.kind==="decor"){const meta=decorSprite(item.decor),sprite=sprites.get(meta.src);if(sprite){const scale=Math.min(248/meta.width,260/meta.height)*decorScale(item.decor),dw=meta.width*scale,dh=meta.height*scale;ctx.drawImage(sprite,meta.x,meta.y,meta.width,meta.height,x+(248-dw)/2,y+310-dh+meta.overhang*scale,dw,dh);}}
    else if(item.kind==="pet"){
     const m=modelFor(item.pet.species),a=petAppearance(item.pet),art=m?shelfPetSprite(m,a.modelStage):null;
     if(art){const img=await loadImage(art.src),scale=Math.min(248/art.width,220/art.height)*shelfPetScale(a.modelStage,a.mini),dw=art.width*scale,dh=art.height*scale;ctx.drawImage(img,art.x,art.y,art.width,art.height,x+(248-dw)/2,y+310-dh,dw,dh);}
    }
   }
   const board=ctx.createLinearGradient(0,y+310,0,y+350);board.addColorStop(0,wood[2]);board.addColorStop(.24,wood[0]);board.addColorStop(1,wood[1]);ctx.fillStyle=board;ctx.fillRect(20,y+310,920,40);
   if(["Gold inlay","Pearl ribbon","Antique brass","Brushed steel","Industrial rivets","Heritage frame"].includes(style.trim)){
    ctx.fillStyle=style.trim==="Pearl ribbon"?"#f9e7d8":style.trim==="Brushed steel"||style.trim==="Industrial rivets"?"#91a0a9":style.trim==="Antique brass"?"#ab7847":"#d4b373";ctx.fillRect(20,y+313,920,4);
   }
   if(style.lights){
    if(style.lightStyle==="Warm strip"||style.lightStyle==="Cool blue strip")paintStrip(ctx,style.lightStyle,46,y+328,868);
    else for(let i=0;i<12;i++)paintLight(ctx,style.lightStyle,55+i*77,y+326+(i%2)*7);
   }
   y+=350;
  }
 }
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Could not create your picture.")),"image/png"));
}

export function ReadingBookshelf({groups,session,onBook,onShareBook,ordinary,onDiscover,onGoals}:{groups:Group[];session:ReaderSession|null;onBook:(book:Book)=>void;onShareBook:(book:Book)=>void;ordinary:ReactNode;onDiscover:()=>void;onGoals:()=>void}){
 const key=storageKey(session?.user.id||"guest"),[style,setStyle]=useState<ShelfStyle>(defaultShelfStyle),[draft,setDraft]=useState<ShelfStyle>(defaultShelfStyle);
 const [ready,setReady]=useState(false),[editor,setEditor]=useState(false),[share,setShare]=useState(false),[tab,setTab]=useState("Finish"),[group,setGroup]=useState<ShelfSection>("Favorites"),[shareGroup,setShareGroup]=useState<ShelfSection|"all">("all");
 const [pets,setPets]=useState<Shelfling[]>([]),[petIssue,setPetIssue]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[exporting,setExporting]=useState(false);
 const [care,setCare]=useState<{pet?:string;adopt:boolean}|null>(null),[petsLoaded,setPetsLoaded]=useState(false);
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
  let active=true;setPets([]);setPetIssue("");setPetsLoaded(false);
  if(!session)return;
  const refresh=()=>{shelfRpc<ShelflingDashboard>(session,"blk_shelfling_dashboard",{p_author:"",p_day:localDay()}).then(data=>{if(active){setPets(data.pets);setPetIssue("");setPetsLoaded(true);}}).catch(()=>{if(active)setPetIssue("Your Shelflings couldn't load. Try reopening this screen.");});};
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
 function addDecor(kind:DecorKind){setDraft(d=>({...d,decor:[...d.decor.filter(item=>!(item.kind===kind&&item.section===group)),{kind,section:group,side:"right" as const}].slice(0,decorLimit)}));}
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
  {session&&<button type="button" className="rb-shelfling-entry" onClick={()=>setCare({adopt:petsLoaded&&!pets.length})}>{petsLoaded&&!pets.length?"Meet your Shelfling":"My Shelflings"} <span>{petsLoaded&&!pets.length?"Explore the Adoption Center":"Care, play & grow"}</span></button>}
  {notice&&!share&&<p className="rb-notice" role="status">{notice}</p>}
  {style.view==="list"?ordinary:<><Scene groups={displayGroups} style={style} pets={pets} onBook={onBook} onShareBook={onShareBook} onCare={pet=>setCare({pet:petKey(pet),adopt:false})}/>{!groups.some(g=>g.books.length)&&<button className="rb-main" type="button" onClick={onDiscover}>Discover books</button>}</>}
  {session&&<Dialog open={!!care} onOpenChange={open=>{if(!open)setCare(null);}}><DialogContent className="rb-dialog rb-care-dialog"><DialogHeader><DialogTitle>{care?.adopt?"Meet your Shelfling":"Shelfling care"}</DialogTitle><DialogDescription>Adopt, care for, and grow your companions with your reading goals.</DialogDescription></DialogHeader>{care&&<Shelflings key={care.pet||"all"} session={session} direct initialAdoption={care.adopt} preferredPet={care.pet} onGoals={()=>{setCare(null);onGoals();}}/>}</DialogContent></Dialog>}
  <Dialog open={editor} onOpenChange={open=>{if(!busy)setEditor(open);}}>
   <DialogContent className="rb-dialog">
    <DialogHeader><DialogTitle>Style Your Shelf</DialogTitle><DialogDescription>Make your reading corner yours. Mix and match every detail. Your books and reading statuses stay the same.</DialogDescription></DialogHeader>
    <div className="rb-preview"><Scene groups={groups.filter(g=>g.section===group).map(g=>({...g,books:g.books.slice(0,6)}))} style={draft} pets={pets} onBook={()=>{}} clean/></div>
    <div className="rb-tabs" style={{gridTemplateColumns:"repeat(4,minmax(0,1fr))"}} role="group" aria-label="Shelf customization">{["Finish","Wall","Trim","Lights","Decor","Shelfling","Layout","Themes"].map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div className="rb-editor-content">
     <label className="rb-select">Shelf section<select value={group} onChange={e=>setGroup(e.target.value as ShelfSection)}>{shelfSections.map(s=><option key={s} value={s}>{sectionLabel(s)}</option>)}</select></label>
     {tab==="Finish"&&<><div className="rb-look-heading">Choose a finish</div><div className="rb-swatches">{finishes.map(f=><button key={f} type="button" aria-pressed={draft.finish===f} onClick={()=>edit({finish:f})}><span className="rb-finish" style={{background:`linear-gradient(130deg,${finishColors[f][2]},${finishColors[f][0]},${finishColors[f][1]})`}}/>{f}</button>)}</div></>}
     {tab==="Themes"&&<><p style={{fontSize:".8rem",lineHeight:1.4}}>Pick a theme to preview it. Materials change across your shelf; matching décor replaces the selected section’s décor. Your books, book order and Shelfling stay put.</p><div className="rb-swatches rb-look-picker" role="group" aria-label="Shelf themes">{shelfThemes.map(theme=><button key={theme.name} type="button" aria-pressed={isShelfTheme(draft,theme,group)} onClick={()=>setDraft(d=>applyShelfTheme(d,theme,group))}><ThemeSample theme={theme}/>{theme.name}</button>)}</div></>}
     {tab==="Wall"&&<div className="rb-swatches">{walls.map(w=><button key={w} type="button" aria-pressed={draft.wall===w} onClick={()=>edit({wall:w})}><span className="rb-wall-swatch" style={{backgroundColor:wallColors[w]}} data-wall={w}/>{w}</button>)}</div>}
     {tab==="Trim"&&<div className="rb-swatches rb-trim-picker">{trims.map(t=><button key={t} type="button" aria-pressed={draft.trim===t} onClick={()=>edit({trim:t})}><span className="rb-trim-sample" data-trim={t} style={{"--rb-wood":finishColors[draft.finish][0],"--rb-shadow":finishColors[draft.finish][1],"--rb-edge":finishColors[draft.finish][2]} as CSSProperties}><span/></span>{t}</button>)}</div>}
     {tab==="Lights"&&<><label className="rb-check"><input type="checkbox" checked={draft.lights} onChange={e=>edit({lights:e.target.checked})}/> Shelf lights</label><div className="rb-swatches rb-light-picker">{lightStyles.map(l=><button key={l} type="button" aria-pressed={draft.lightStyle===l&&draft.lights} onClick={()=>edit({lightStyle:l,lights:true})}><span className="rb-light-sample" data-lights={l}><span className="rb-lights" aria-hidden="true">{Array.from({length:5},(_,i)=><i key={i}/>)}</span></span>{l}</button>)}</div></>}
     {tab==="Decor"&&<><div className="rb-swatches rb-decor-picker">{decorKinds.map(d=><button key={d} type="button" aria-label={d} aria-pressed={draft.decor.some(x=>x.kind===d&&x.section===group)} onClick={()=>toggleDecor(d)}><Decor kind={d}/>{d}</button>)}</div>{draft.decor.filter(d=>d.section===group).map(d=><div className="rb-place" key={d.kind}><span>{d.kind}</span><button type="button" aria-pressed={d.side==="left"} onClick={()=>edit({decor:draft.decor.map(p=>p===d?{...p,side:"left"}:p)})}>Left</button><button type="button" aria-pressed={d.side==="right"} onClick={()=>edit({decor:draft.decor.map(p=>p===d?{...p,side:"right"}:p)})}>Right</button></div>)}</>}
     {tab==="Shelfling"&&<>{pets.length?<><div className="rb-pet-picker">{pets.map(p=><div className="rb-pet-choice" key={petKey(p)}><Pet pet={p} clean/><button type="button" aria-pressed={draft.pet?.key===petKey(p)&&draft.pet.section===group} onClick={()=>edit({pet:{key:petKey(p),section:group,side:"right"}})}>{p.name} — place here</button></div>)}</div>{draft.pet&&<div className="rb-place"><span>Placement</span><button type="button" aria-pressed={draft.pet.side==="left"} onClick={()=>edit({pet:{...draft.pet!,side:"left"}})}>Left</button><button type="button" aria-pressed={draft.pet.side==="right"} onClick={()=>edit({pet:{...draft.pet!,side:"right"}})}>Right</button><button type="button" onClick={()=>edit({pet:null})}>Remove from shelf</button></div>}</>:<div><p>{petIssue||"Adopt a Shelfling, then choose it here to place it on the shelf."}</p>{session&&<button type="button" className="rb-main" onClick={()=>{setEditor(false);setCare({adopt:true});}}>Visit Adoption Center</button>}</div>}</>}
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
