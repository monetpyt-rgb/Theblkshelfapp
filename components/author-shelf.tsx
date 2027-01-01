"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Bell, BellRing, BookOpen, ChevronDown, ChevronUp, LockKeyhole, Plus, RefreshCw, Share2, Trash2 } from "lucide-react";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase-config";
import type { ReaderSession } from "@/lib/reader-auth";
import "./author-shelf.css";
import { createPortal } from "react-dom";
import { palettes } from "@/lib/shelfspace";
import { GENRES, SUBGENRES, VIBES, REPRESENTATION, SPICE_LEVELS, AGE_RANGES, FORMATS, KIDS_CATEGORIES } from "@/lib/submission-options";
import { selectionList, bookDefaults, profileDefaults, bookPayload, profilePayload, EXCLUSIVE_RULES } from "@/lib/submission-contract";
import { Shelflings, WordGauge, shelfRpc } from "./shelflings";
import { WritingGoals } from "./writing-goals";
import { DraftNotificationSettings } from "./draft-notification-settings";
type Session=ReaderSession|null;
type Wip={id?:string;title:string;cover_path?:string|null;genres?:string|null;tropes?:string|null;release_date?:string|null;word_count?:number|null;word_goal?:number|null;progress?:number|null;status?:string|null;visibility:string;share_progress?:boolean;share_word_count?:boolean;share_release_date?:boolean;subscribed?:boolean;graduation_submission_id?:string;published_at?:string};
type Row=Record<string,any>;
type Manager={author:Row;wips:Wip[];books:Row[];submissions:Row[]};
type PenName={id:string;name:string;image?:string};
type AuthorColor=typeof palettes[number];
function validColor(value:unknown):AuthorColor{return palettes.includes(value as AuthorColor)?value as AuthorColor:"Espresso";}
function AuthorColorStyles(){return <link rel="stylesheet" href="/author-profile-colors.css" precedence="default"/>;}
const statuses=["Brainstorming","Plotting","Drafting","Revising","Editing","On Hold","Complete"];
const emptyWip:Wip={title:"",genres:"",tropes:"",visibility:"private",status:"Brainstorming",progress:0,word_count:0,share_progress:false,share_word_count:false,share_release_date:false};
function headers(session:Session){return {apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+(session?.access_token||SUPABASE_ANON_KEY),"Content-Type":"application/json"};}
async function rpc<T>(session:Session,name:string,body:Row={}):Promise<T>{const r=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+name,{method:"POST",headers:headers(session),body:JSON.stringify(body)});const value=await r.json().catch(()=>null);if(!r.ok)throw new Error(value?.message||"Something went wrong. Please try again.");return value as T;}
function errorText(e:unknown){return e instanceof Error?e.message:"Something went wrong.";}
function pathEncode(path:string){return path.split("/").map(encodeURIComponent).join("/");}
async function upload(session:ReaderSession,file:File,bucket:string){const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type];if(!ext||file.size>8*1024*1024)throw new Error("Choose a JPG, PNG, or WebP image under 8 MB.");const path=(bucket==="blk-author-wip-covers"?"":"pending/author-shelf/")+session.user.id+"/"+crypto.randomUUID()+"."+ext;const r=await fetch(SUPABASE_URL+"/storage/v1/object/"+bucket+"/"+pathEncode(path),{method:"POST",headers:{...headers(session),"Content-Type":file.type},body:file});if(!r.ok)throw new Error("Image upload failed. Please try again.");return path;}
function Cover({wip,author,session}:{wip:Wip;author:string;session:Session}){
 const [src,setSrc]=useState("");
 useEffect(()=>{let alive=true;setSrc("");if(wip.cover_path)fetch(SUPABASE_URL+"/storage/v1/object/sign/blk-author-wip-covers/"+pathEncode(wip.cover_path),{method:"POST",headers:headers(session),body:JSON.stringify({expiresIn:60})}).then(r=>r.ok?r.json():null).then(v=>{if(alive&&v?.signedURL)setSrc(v.signedURL.startsWith("http")?v.signedURL:SUPABASE_URL+(v.signedURL.startsWith("/storage/v1")?"":"/storage/v1")+v.signedURL);}).catch(()=>{});return()=>{alive=false;};},[wip.cover_path,session?.access_token]);
 return <div className={"as-cover "+(wip.visibility==="under_wraps"?"as-secret":"")}>{src?<img src={src} alt={wip.title+" cover"} onError={()=>setSrc("")}/>:<div className="as-placeholder"><span>{wip.title||"Untitled project"}</span>{wip.visibility==="under_wraps"&&<b>?</b>}<small>{author}</small></div>}</div>;
}
function Bookcase({wips,author,session,onNotify}:{wips:Wip[];author:string;session:Session;onNotify?:(wip:Wip)=>void}){return <div className="as-bookcase">{Array.from({length:Math.ceil(wips.length/2)},(_,i)=><div className="as-shelf-row" key={i}>{wips.slice(i*2,i*2+2).map(w=><div className="as-book" key={w.id}><Cover wip={w} author={author} session={session}/><div className="as-book-info">{w.visibility==="under_wraps"?<div>Under Wraps</div>:<>{w.status&&<div className="as-progress-label"><span>{w.status}</span>{w.progress!=null&&<span>{w.progress}%</span>}</div>}{w.progress!=null&&<progress value={w.progress} max={100} aria-label={w.title+" progress"}/>}
 {w.genres&&<small>{w.genres}</small>}{w.tropes&&<small>{w.tropes}</small>}{w.word_count!=null&&<small>{w.word_count.toLocaleString()} words{w.word_goal?" / "+w.word_goal.toLocaleString():""}</small>}{w.release_date&&<small>Release: {w.release_date}</small>}</>}
 {onNotify&&<button type="button" className="as-outline" onClick={()=>onNotify(w)}>{w.subscribed?<BellRing size={15}/>:<Bell size={15}/>} {w.subscribed?"Notifying me":"Notify Me"}</button>}</div></div>)}</div>)}</div>;}
type ReadingOrderItem={bookId:string;note:string;optional:boolean};
type PublicOrderItem=ReadingOrderItem&{title:string;coverPath?:string|null};
type ReadingOrder={id?:string;title:string;note:string;is_public:boolean;items:ReadingOrderItem[]};
type PublicReadingOrder={id:string;title:string;note:string;items:PublicOrderItem[]};
const emptyReadingOrder=():ReadingOrder=>({title:"",note:"",is_public:false,items:[]});
async function readingOrderRpc<T>(session:Session,name:string,body:Row):Promise<T>{
 const r=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+name,{method:"POST",headers:headers(session),body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const v=await r.json().catch(()=>null);
 if(!r.ok)throw new Error(v?.message||"Reading orders couldn't load. Please try again.");
 return v as T;
}
function ReadingOrderCover({item}:{item:PublicOrderItem}){
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[item.coverPath]);
 return <div className="reading-order-cover">{item.coverPath&&!failed?<img src={SUPABASE_URL+"/storage/v1/object/public/covers/"+encodeURIComponent(item.coverPath)} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<BookOpen size={22} aria-hidden="true"/>}</div>;
}
function PublicReadingOrders({authorId,onBook}:{authorId:string;onBook:(book:PublicOrderItem)=>void}){
 const [orders,setOrders]=useState<PublicReadingOrder[]>([]);
 useEffect(()=>{
  let alive=true,revision=0;setOrders([]);
  const load=()=>{const request=++revision;readingOrderRpc<PublicReadingOrder[]>(null,"blk_reading_orders_public",{p_author:authorId}).then(v=>{if(alive&&request===revision)setOrders(Array.isArray(v)?v:[]);}).catch(()=>{});};
  load();window.addEventListener("blk-reading-orders-changed",load);window.addEventListener("focus",load);
  return()=>{alive=false;window.removeEventListener("blk-reading-orders-changed",load);window.removeEventListener("focus",load);};
 },[authorId]);
 if(!orders.length)return null;
 return <details className="author-reading-order">
  <summary>Suggested Reading Order</summary>
  <div className="reading-order-content">
  {orders.map(order=><section key={order.id} className="reading-order-guide">
   <h3>{order.title}</h3>{order.note&&<p className="reading-order-note">{order.note}</p>}
   <ol aria-label={order.title} className="reading-order-list">
    {order.items.map((item,i)=><li key={item.bookId}><button type="button" data-book-open={item.bookId} onClick={()=>onBook(item)} className="reading-order-book">
     <strong className="reading-order-number" aria-label={"Book "+(i+1)}>{i+1}</strong>
     <ReadingOrderCover item={item}/><span className="reading-order-book-info"><strong>{item.title||"Untitled book"}</strong>{item.optional&&<small className="reading-order-optional">Optional read</small>}{item.note&&<small className="reading-order-note">{item.note}</small>}</span>
    </button></li>)}
   </ol>
  </section>)}
  </div>
 </details>;
}
function ReadingOrderManager({authorId,session,books}:{authorId:string;session:ReaderSession;books:Row[]}){
 const [orders,setOrders]=useState<ReadingOrder[]|null>(null),[editing,setEditing]=useState<ReadingOrder|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[message,setMessage]=useState(""),[search,setSearch]=useState(""),[selected,setSelected]=useState("");
 const drag=useRef<string|null>(null),request=useRef(0);
 const catalog=Array.from(new Map(books.filter(b=>b.Book_ID).map(b=>[String(b.Book_ID),b] as const)).values()).sort((a,b)=>String(a.Title||"").localeCompare(String(b.Title||"")));
 const available=catalog.filter(b=>!editing?.items.some(i=>i.bookId===String(b.Book_ID))&&String(b.Title||"").toLowerCase().includes(search.toLowerCase().trim()));
 const missing=editing?.items.some(i=>!catalog.some(b=>String(b.Book_ID)===i.bookId))||false;
 async function load(){const id=++request.current;setErr("");try{const v=await readingOrderRpc<ReadingOrder[]>(session,"blk_reading_orders_manage",{p_author:authorId});if(id===request.current)setOrders(Array.isArray(v)?v:[]);}catch(e){if(id===request.current)setErr(errorText(e));}}
 useEffect(()=>{void load();return()=>{request.current++;};},[authorId,session.access_token]);
 function start(order:ReadingOrder){setEditing({...order,items:order.items.map(i=>({...i}))});setSelected("");setSearch("");setErr("");setMessage("");}
 function update(patch:Partial<ReadingOrder>){setEditing(v=>v?{...v,...patch}:v);}
 function changeItem(id:string,patch:Partial<ReadingOrderItem>){setEditing(v=>v?{...v,items:v.items.map(i=>i.bookId===id?{...i,...patch}:i)}:v);}
 function move(from:string,to:string){setEditing(v=>{if(!v||from===to)return v;const items=[...v.items],a=items.findIndex(i=>i.bookId===from),b=items.findIndex(i=>i.bookId===to);if(a<0||b<0)return v;const [item]=items.splice(a,1);items.splice(b,0,item);return {...v,items};});}
 function add(){if(!selected||!available.some(b=>String(b.Book_ID)===selected))return;setEditing(v=>v&&v.items.length<100&&!v.items.some(i=>i.bookId===selected)?{...v,items:[...v.items,{bookId:selected,note:"",optional:false}]}:v);setSelected("");}
 async function save(e:FormEvent){e.preventDefault();if(!editing||busy)return;setBusy(true);setErr("");setMessage("");try{
  await readingOrderRpc<string>(session,"blk_reading_orders_save",{p_author:authorId,p_id:editing.id||null,p_title:editing.title,p_note:editing.note,p_public:editing.is_public,p_items:editing.items});
  setEditing(null);setMessage(editing.is_public?"Published to your Author Shelf.":"Saved as a private reading order.");window.dispatchEvent(new Event("blk-reading-orders-changed"));await load();
 }catch(e){setErr(errorText(e));}finally{setBusy(false);}}
 async function archive(order:ReadingOrder){if(!order.id||busy||!window.confirm('Remove "'+order.title+'" from your reading orders? Readers will no longer see it.'))return;setBusy(true);setErr("");setMessage("");try{await readingOrderRpc(session,"blk_reading_orders_archive",{p_author:authorId,p_id:order.id});setMessage("Reading order removed.");window.dispatchEvent(new Event("blk-reading-orders-changed"));await load();}catch(e){setErr(errorText(e));}finally{setBusy(false);}}
 return <div style={{display:"grid",gap:".75rem",minWidth:0}}><h3>Suggested Reading Order</h3><p>Guide readers through your catalog. Create separate orders for different series, universes, or the best place to start.</p>
  {message&&<p role="status">{message}</p>}{err&&<p className="as-error" role="alert">{err} {!editing&&<button type="button" className="as-outline" onClick={()=>void load()}>Retry</button>}</p>}
  {editing?<form className="as-form" onSubmit={save}>
   <label className="as-field">Reading order name<input value={editing.title} maxLength={100} required placeholder="e.g. The Carvalho Universe" disabled={busy} onChange={e=>update({title:e.target.value})}/></label>
   <label className="as-field">Intro / reading advice (optional)<textarea value={editing.note} maxLength={1000} rows={3} disabled={busy} placeholder="Where should readers start?" onChange={e=>update({note:e.target.value})}/></label>
   <fieldset disabled={busy||editing.items.length>=100} style={{display:"grid",gap:".5rem",minWidth:0}}><legend>Add books from your catalog</legend>
    <label className="as-field">Find a book<input value={search} onChange={e=>{setSearch(e.target.value);setSelected("");}} placeholder="Search by title"/></label>
    <label className="as-field">Choose a book<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{available.length?"Select a book":"No matching books"}</option>{available.map(b=><option key={String(b.Book_ID)} value={String(b.Book_ID)}>{b.Title||"Untitled book"}</option>)}</select></label>
    <button type="button" className="as-outline" disabled={!selected} onClick={add}><Plus size={16}/> Add to order</button>
   </fieldset>
   {editing.items.length>0&&<p>Drag to reorder on desktop, or use the up/down arrows on any device.</p>}
   <ol aria-label="Reading order books" style={{listStyle:"none",margin:0,padding:0,display:"grid",gap:".65rem"}}>
    {editing.items.map((item,i)=>{const book=catalog.find(b=>String(b.Book_ID)===item.bookId);return <li key={item.bookId} onDragOver={e=>{if(drag.current)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!busy&&drag.current)move(drag.current,item.bookId);drag.current=null;}} style={{padding:".65rem",border:"1px solid var(--as-manager-border,#765644)",borderRadius:10,display:"grid",gap:".45rem",minWidth:0}}>
     <div style={{display:"flex",alignItems:"center",gap:".5rem",minWidth:0}}>
       <span draggable={!busy} onDragStart={e=>{drag.current=item.bookId;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",item.bookId);}} onDragEnd={()=>{drag.current=null;}} title="Drag to reorder" aria-hidden="true" style={{cursor:"grab",fontSize:"1.25rem"}}>⠿</span>
       <strong style={{overflowWrap:"anywhere",flex:1}}>{i+1}. {book?.Title||"Book no longer in catalog"}</strong>
     </div>
     {!book&&<small className="as-error">Remove this unavailable book before saving.</small>}
     <div className="as-actions">
       <button type="button" className="as-outline" disabled={busy||i===0} aria-label={"Move book "+(i+1)+" up"} onClick={()=>move(item.bookId,editing.items[i-1].bookId)}><ChevronUp size={18}/></button>
       <button type="button" className="as-outline" disabled={busy||i===editing.items.length-1} aria-label={"Move book "+(i+1)+" down"} onClick={()=>move(item.bookId,editing.items[i+1].bookId)}><ChevronDown size={18}/></button>
       <button type="button" className="as-outline" disabled={busy} aria-label={"Remove book "+(i+1)} onClick={()=>update({items:editing.items.filter(x=>x.bookId!==item.bookId)})}><Trash2 size={16}/> Remove</button>
     </div>
     <label className="as-check"><input type="checkbox" checked={item.optional} disabled={busy} onChange={e=>changeItem(item.bookId,{optional:e.target.checked})}/> Optional read (novella, bonus, or standalone)</label>
     <label className="as-field">Reading note (optional)<input value={item.note} maxLength={400} disabled={busy} onChange={e=>changeItem(item.bookId,{note:e.target.value})} placeholder="e.g. Read after Book 1"/></label>
    </li>;})}
   </ol>
   <label className="as-check"><input type="checkbox" checked={editing.is_public} disabled={busy} onChange={e=>update({is_public:e.target.checked})}/> Show this reading order to readers</label>
   <small>{editing.is_public?"Readers will see this order on your published Author Shelf.":"Private — only you can see this draft."}</small>
   <div className="as-actions"><button type="submit" className="as-primary" disabled={busy||missing||!editing.title.trim()||(editing.is_public&&!editing.items.length)}>{busy?"Saving…":editing.is_public?"Save & publish":"Save privately"}</button><button type="button" className="as-outline" disabled={busy} onClick={()=>{setEditing(null);setErr("");}}>Cancel</button></div>
  </form>:orders===null?(err?null:<p role="status">Loading reading orders…</p>):<>
   <button type="button" className="as-primary" disabled={busy||orders.length>=20} onClick={()=>start(emptyReadingOrder())}><Plus size={16}/> Create reading order</button>
   {!orders.length&&<p>No reading orders yet. Create your first guide.</p>}
   {orders.map(order=><div key={order.id} className="as-submission-row" style={{border:"1px solid var(--as-manager-border,#765644)",borderRadius:10}}><strong>{order.title}</strong><span>{order.is_public?"Public":"Private"} · {order.items.length} {order.items.length===1?"book":"books"}</span><div className="as-actions"><button type="button" className="as-outline" disabled={busy} onClick={()=>start(order)}>Edit</button><button type="button" className="as-outline" disabled={busy} onClick={()=>void archive(order)}><Trash2 size={16}/> Remove</button></div></div>)}
  </>}
 </div>;
}

export function AuthorShelf({authorId,title,image,published,session,onLogin,onBook,initialDraft=false}:{initialDraft?:boolean;authorId:string;title:string;image?:string;published:(onFrameDocument:(doc:Document)=>void)=>ReactNode;session:Session;onLogin:()=>void;onBook:(book:PublicOrderItem)=>void}){
 const [theme,setTheme]=useState<AuthorColor>("Espresso");
 const [readingOrderMount,setReadingOrderMount]=useState<HTMLElement|null>(null);
 function connectPublishedFrame(doc:Document) {
  const mount=doc.getElementById("author-reading-order-slot");
  setReadingOrderMount(mount);
 }
 useEffect(()=>{let active=true;setTheme("Espresso");rpc<unknown>(null,"blk_author_get_theme",{p_author:authorId}).then(value=>{if(active)setTheme(validColor(value));}).catch(()=>{});return()=>{active=false;};},[authorId]);
 const [tab,setTab]=useState(initialDraft?"draft":"published");const [data,setData]=useState<{author:Row;wips:Wip[]}|null>(null);const [err,setErr]=useState("");const [loading,setLoading]=useState(false);const [busy,setBusy]=useState(false);const [deliverySettings,setDeliverySettings]=useState(false);
 async function load(){setLoading(true);setErr("");try{setData(await rpc(session,"blk_author_public",{p_author:authorId}));}catch(e){setErr(errorText(e));}finally{setLoading(false);}}
 useEffect(()=>{if(tab==="draft")void load();},[tab,authorId,session?.access_token]);
 async function notify(w:Wip){if(!session){onLogin();return;}if(busy)return;setBusy(true);try{await rpc(session,"blk_author_subscribe",{p_wip:w.id,p_enabled:!w.subscribed});setData(d=>d?{...d,wips:d.wips.map(x=>x.id===w.id?{...x,subscribed:!w.subscribed}:x)}:d);if(!w.subscribed)setDeliverySettings(true);}catch(e){setErr(errorText(e));}finally{setBusy(false);}}
 return <section className="as-public" data-author-color={theme}><AuthorColorStyles/><div className="as-tabs" role="tablist" aria-label="Author Shelf"><button role="tab" aria-selected={tab==="published"} onClick={()=>setTab("published")}>Published</button><button role="tab" aria-selected={tab==="draft"} onClick={()=>setTab("draft")}>Draft Shelf</button></div>
 <div hidden={tab!=="published"}>{published(connectPublishedFrame)}{readingOrderMount&&createPortal(<PublicReadingOrders key={authorId} authorId={authorId} onBook={onBook}/>,readingOrderMount)}</div>{tab==="draft"&&<div className="as-draft"><header className="as-author-head">{image&&<img src={image} alt="" />}<div><p>Author Shelf</p><h1>{data?.author.name||title}</h1></div></header>{session&&deliverySettings&&<DraftNotificationSettings key={session.user.id} session={session}/>} {loading?<p role="status">Loading the Draft Shelf…</p>:err?<div role="alert">{err} <button className="as-outline" onClick={load}>Retry</button></div>:data?.wips.length?<Bookcase wips={data.wips} author={data.author.name} session={session} onNotify={notify}/>:<div className="as-empty"><BookOpen/><p>No projects on display yet.</p></div>}</div>}</section>;
}
function Field({label,value,change,type="text",required=false}:{label:string;value:unknown;change:(s:string)=>void;type?:string;required?:boolean}){return <label className="as-field">{label}<input type={type} value={value==null?"":String(value)} required={required} min={type==="number"?0:undefined} onChange={e=>change(e.target.value)}/></label>;}
function TextArea({label,value,change,required=false}:{label:string;value:unknown;change:(s:string)=>void;required?:boolean}){return <label className="as-field">{label}<textarea rows={3} required={required} value={String(value??"")} onChange={e=>change(e.target.value)}/></label>;}
function Check({label,value,change}:{label:string;value:boolean;change:(b:boolean)=>void}){return <label className="as-check"><input type="checkbox" checked={value} onChange={e=>change(e.target.checked)}/>{label}</label>;}
function WipEditor({wip,session,author,authorId,onSave,onCancel}:{wip:Wip;session:ReaderSession;author:string;authorId:string;onSave:()=>void;onCancel:()=>void}){
 const [v,setV]=useState<Wip>({...wip}),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState("");const set=(key:keyof Wip,value:any)=>setV(x=>({...x,[key]:value}));
 async function save(e:FormEvent){e.preventDefault();setBusy(true);setErr("");try{const path=file?await upload(session,file,"blk-author-wip-covers"):v.cover_path;await rpc(session,"blk_author_save_wip_for",{p_author:authorId,p_wip:{...v,cover_path:path||null}});onSave();}catch(e){setErr(errorText(e));}finally{setBusy(false);}}
 return <form className="as-form" onSubmit={save}><h3>{wip.id?"Edit project":"Add a WIP"}</h3><Field label="Book title" value={v.title} required change={x=>set("title",x)}/><div className="as-editor-cover"><Cover wip={{...v,visibility:"public"}} author={author} session={session}/><div><label className="as-field">Cover image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><button type="button" className="as-outline" onClick={()=>{setFile(null);set("cover_path",null);}}>Use branded title cover</button></div></div>
 <div className="as-form-grid"><MultiChoice label="Genres" value={v.genres} options={GENRES} legacy={wip.genres} change={x=>set("genres",x.join(", "))}/><Field label="Tropes" value={v.tropes} change={x=>set("tropes",x)}/><Field label="Release date (optional)" type="date" value={v.release_date} change={x=>set("release_date",x)}/><Field label="Current word count" type="number" value={v.word_count} change={x=>set("word_count",x)}/><Field label="Word goal (optional)" type="number" value={v.word_goal} change={x=>set("word_goal",x)}/><WordGauge compact value={Number(v.word_count||0)} target={Number(v.word_goal||0)} label="Draft word goal"/><label className="as-field">Status<select value={v.status||"Brainstorming"} onChange={e=>setV(x=>({...x,status:e.target.value,progress:e.target.value==="Complete"?100:x.progress}))}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label></div><label className="as-field">Progress: {v.progress||0}%<input type="range" min="0" max="100" value={v.progress||0} onChange={e=>set("progress",Number(e.target.value))}/></label>
 <label className="as-field">Visibility<select value={v.visibility} onChange={e=>set("visibility",e.target.value)}><option value="private">Private — only you</option><option value="under_wraps">Under Wraps — secret project</option><option value="public">Public — visible to readers</option></select></label>
 <fieldset disabled={v.visibility!=="public"}><legend>Share with readers</legend><Check label="Progress and status" value={!!v.share_progress} change={x=>set("share_progress",x)}/><Check label="Word count and goal" value={!!v.share_word_count} change={x=>set("share_word_count",x)}/><Check label="Release date" value={!!v.share_release_date} change={x=>set("share_release_date",x)}/></fieldset>
 {err&&<p role="alert" className="as-error">{err}</p>}<div className="as-actions"><button className="as-primary" disabled={busy}>{busy?"Saving…":"Save WIP"}</button><button type="button" className="as-outline" disabled={busy} onClick={onCancel}>Cancel</button></div></form>;
}
function SingleChoice({label,value,options,change,required=false,legacy=""}:{label:string;value:unknown;options:readonly string[];change:(s:string)=>void;required?:boolean;legacy?:unknown}){
 const current=String(value??""),previous=String(legacy??"");
 return <label className="as-field">{label}<select value={current} required={required} onChange={e=>change(e.target.value)}><option value="">{required?"Select an option":"None / not applicable"}</option>{previous&&!options.includes(previous)&&<option value={previous}>{previous} (existing)</option>}{options.map(x=><option key={x} value={x}>{x}</option>)}</select></label>;
}
function MultiChoice({label,value,options,change,max,legacy=[]}:{label:string;value:unknown;options:readonly string[];change:(values:string[])=>void;max?:number;legacy?:unknown}){
 const selected=selectionList(value),choices=[...new Set([...options,...selectionList(legacy)])];
 return <div className="as-field"><span>{label}{max?" (up to "+max+")":""}</span><details className="as-option-panel"><summary>{selected.length?selected.length+" selected":"Choose options"}</summary><div className="as-option-list">{choices.map(x=><label className="as-check" key={x}><input type="checkbox" checked={selected.includes(x)} disabled={!selected.includes(x)&&max!==undefined&&selected.length>=max} onChange={e=>change(e.target.checked?[...selected,x]:selected.filter(y=>y!==x))}/>{x}{!options.includes(x)?" (existing)":""}</label>)}</div></details>{selected.length>0&&<small className="as-selection-summary">{selected.join(" · ")}</small>}</div>;
}
const profileFields=[["author_name","Author name","text"],["email_address","Contact email","email"],["website","Website","url"],["amazon","Amazon","url"],["instagram","Instagram","url"],["facebook","Facebook","url"],["tiktok","TikTok","url"],["goodreads","Goodreads","url"],["substack","Substack","url"],["other_socials","Other socials","url"]];
const links=[["website","Website"],["amazon","Amazon"],["barnes_noble","Barnes & Noble"],["bookfunnel","BookFunnel"],["kobo","Kobo"],["apple_books","Apple Books"],["other","Other retailer"]];
function Submission({kind,manager,wip,session,onDone,onCancel}:{kind:string;manager:Manager;wip?:Wip;session:ReaderSession;onDone:(id:string)=>void;onCancel:()=>void}){
 const profile=kind==="profile",existing=kind==="book";
 const [v,setV]=useState<Row>(profile?profileDefaults(manager.author):wip?{title:wip.title,primary_genre:selectionList(wip.genres).find(g=>GENRES.includes(g as typeof GENRES[number]))||"",release_date:wip.release_date,word_count:wip.word_count}:{});const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState("");
 const oldBook=manager.books.find(x=>x.Book_ID===v.book_id),original=profile?profileDefaults(manager.author):oldBook?bookDefaults(oldBook):{};
 const set=(k:string,s:unknown)=>setV(x=>({...x,[k]:s}));
 const [series,setSeries]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setErr("");try{
 const data=profile?profilePayload(v,original):bookPayload(series?v:{...v,series_name:"",series_number:""},original);
 if(existing){if(!oldBook)throw new Error("Choose a published book.");data.book_id=oldBook.Book_ID;}
 if(kind==="new"&&!file)throw new Error("Upload your publication cover.");
 if(file)data.cover_path=await upload(session,file,profile?"author-submissions":"book-submissions");
 const id=await rpc<string>(session,"blk_author_submit_for",{p_author:manager.author.id,p_kind:kind,p_data:data,p_wip:wip?.id||null});if(!id)throw new Error("No submission reference was returned. Check submission history before retrying.");onDone(id);
 }catch(e){setErr(errorText(e));}finally{setBusy(false);}}
 const multi=(k:string,label:string,options:readonly string[],max?:number)=><MultiChoice label={label} value={v[k]} options={options} max={max} legacy={original[k]} change={s=>set(k,s)}/>;
 const single=(k:string,label:string,options:readonly string[],required=false)=><SingleChoice label={label} value={v[k]} options={options} legacy={original[k]} required={required} change={s=>set(k,s)}/>;
 const field=(k:string,label:string,type="text",required=false)=><Field label={label} value={v[k]} type={type} required={required} change={s=>set(k,s)}/>;
 return <form onSubmit={submit} className="as-form"><h3>{profile?"Update author profile":existing?"Update published book":wip?"Graduate to Published":"Submit new book"}</h3><p>Changes go to the BLK Shelf team for approval. They will not appear in the published catalog until approved.</p>
 {existing&&<label className="as-field">Choose a published book<select required value={v.book_id||""} onChange={e=>{const b=manager.books.find(x=>x.Book_ID===e.target.value);const next=b?bookDefaults(b):{};setV(next);setSeries(!!next.series_name);setFile(null);setErr("");}}><option value="">Select a book</option>{manager.books.map(b=><option key={b.Book_ID} value={b.Book_ID}>{b.Title}</option>)}</select></label>}
 {(!existing||v.book_id)&&<fieldset className="as-submission-fields" disabled={busy}>
 {profile?<><div className="as-form-grid">{profileFields.slice(0,2).map(([k,label,type])=><Field key={k} label={label} value={v[k]} type={type} required change={s=>set(k,s)}/>)}{multi("genres","Primary genres",GENRES)}</div><TextArea label="Biography" value={v.bio} required change={s=>set("bio",s)}/><h4>Profile links</h4><div className="as-form-grid">{profileFields.slice(2).map(([k,label,type])=><Field key={k} label={label} value={v[k]} type={type} change={s=>set(k,s)}/>)}</div></>:<>
 <div className="as-form-grid">{field("title","Book title","text",true)}{field("release_date","Release date","date",true)}</div><TextArea label="Description" value={v.description} required change={s=>set("description",s)}/>
 <h4>Book categories</h4><div className="as-form-grid">{single("primary_genre","Primary genre",GENRES,true)}{multi("sub_genres","Subgenres",SUBGENRES,3)}{multi("vibes","Vibes (required)",VIBES,3)}{single("spice_level","Spice level",SPICE_LEVELS,true)}{single("age_range","Age range",AGE_RANGES,true)}{multi("representation","Representation",REPRESENTATION)}{multi("available_formats","Available formats (required)",FORMATS)}{single("kids_category","Children’s / youth category",KIDS_CATEGORIES)}</div>
 <h4>Book details</h4><div className="as-form-grid">{field("word_count","Word count","number")}{field("page_count","Page count","number")}</div><Check label="Part of a series" value={series} change={setSeries}/>{series&&<div className="as-form-grid">{field("series_name","Series name","text",true)}{field("series_number","Series number","number",true)}</div>}{field("co_author_names","Co-author names (if applicable)")}
 {selectionList(v.available_formats).includes("Audiobook")&&<><h4>Audiobook</h4><div className="as-form-grid">{field("audio_narrators","Narrator names")}{field("audio_link","Audiobook link","url")}</div></>}
 <h4>Retailer links</h4><div className="as-field"><label htmlFor="author-exclusive-request">Would you like this book considered for BLK Shelf Exclusives?</label><p id="author-exclusive-rules">{EXCLUSIVE_RULES}</p><select id="author-exclusive-request" aria-describedby="author-exclusive-rules" value={v.exclusive_requested===true?"yes":"no"} onChange={e=>set("exclusive_requested",e.target.value==="yes")}><option value="no">{original.exclusive_requested===true?"No, remove this book from BLK Shelf Exclusives.":"No"}</option><option value="yes">Yes, I agree to both requirements and request review.</option></select><small>Requests are reviewed by The BLK Shelf team before the exclusive designation changes.</small></div><div className="as-form-grid">{links.map(([k,label])=><Field key={k} label={label} type="url" value={v.retailer_links?.[k]} change={s=>setV(x=>({...x,retailer_links:{...x.retailer_links,[k]:s}}))}/>)}</div></>}
 <label className="as-field">{profile?"Replacement author photo (optional)":existing?"Replacement book cover (optional)":"Publication cover (required)"}<input key={v.book_id||kind} type="file" required={kind==="new"} accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>{wip&&<p>Choose the publication cover. Private draft covers are never copied automatically.</p>}</fieldset>}
 {err&&<p role="alert" className="as-error">{err}</p>}<div className="as-actions"><button className="as-primary" disabled={busy||(existing&&!v.book_id)}>{busy?"Submitting…":"Submit for approval"}</button><button type="button" className="as-outline" onClick={onCancel} disabled={busy}>Cancel</button></div></form>;
}
function Annual({session,name,authorId,revision}:{session:ReaderSession;name:string;authorId:string;revision:number}){const [year,setYear]=useState(new Date().getFullYear()),[data,setData]=useState<Row|null>(null),[logged,setLogged]=useState(0),[savedRevision,setSavedRevision]=useState(0),[g,setG]=useState<Row>({}),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);async function load(){try{const d=await rpc<Row>(session,"blk_author_annual_for",{p_author:authorId,p_year:year});setData(d);setG(d.goals||{});setLogged(0);if(year<=new Date().getFullYear()){const today=new Date();const day=year===today.getFullYear()?new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10):year+"-12-31";try{const writing=await shelfRpc<{year_logged:number}>(session,"blk_author_writing_for",{p_author:authorId,p_day:day});setLogged(writing.year_logged);}catch{/* Existing annual goals remain available if the writing service is temporarily unavailable. */}}}catch(e){setMsg(errorText(e));}}useEffect(()=>{setData(null);setMsg("");void load();},[year,revision,session.access_token]);async function save(e:FormEvent){e.preventDefault();setBusy(true);try{await rpc(session,"blk_author_save_goals_for",{p_author:authorId,p_year:year,p_goals:g});await load();setSavedRevision(v=>v+1);setMsg("Goals saved.");}catch(e){setMsg(errorText(e));}finally{setBusy(false);}}async function share(){const text=name+" • "+year+" Author Wrapped | The BLK Shelf\n"+data?.wrapped_active+" public WIPs • "+data?.wrapped_completed+" public manuscripts completed • "+data?.published+" books published";try{if(navigator.share)await navigator.share({title:"My Author Wrapped",text});else{await navigator.clipboard.writeText(text);setMsg("Author Wrapped copied.");}}catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setMsg("Couldn't share. Please try again.");}}
 return <div className="as-form"><h3>Annual Author Goals</h3><label className="as-field">Year<select value={year} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:7},(_,i)=>new Date().getFullYear()-3+i).map(y=><option key={y}>{y}</option>)}</select></label>{data&&<><div className="as-stat-grid">{[["Active WIPs",data.active],["Manuscripts completed",data.completed],["Books published",data.published]].map(([l,n])=><div key={l}><strong>{n}</strong><span>{l}</span></div>)}</div><p>Genres written: {data.genres.join(", ")||"None logged yet"}</p><WordGauge value={Number(data.goals?.words_written||0)+logged} target={Number(data.goals?.word_goal||0)} label="Annual word goal"/><p>{logged.toLocaleString()} words from daily writing logs.</p><form onSubmit={save}><div className="as-form-grid">{[["manuscript_goal","Manuscript goal"],["publication_goal","Publishing goal"],["words_written","Additional words this year (not logged in Writing goals)"],["word_goal","Annual word goal (optional)"]].map(([k,l])=><Field key={k} label={l} type="number" value={g[k]} change={v=>setG(x=>({...x,[k]:v}))}/>)}</div><MultiChoice label="Genre bucket list" value={g.genre_bucket_list} options={GENRES} legacy={data.goals?.genre_bucket_list} change={v=>setG(x=>({...x,genre_bucket_list:v.join(", ")}))}/><button className="as-primary" disabled={busy}>Save annual goals</button></form>{year===new Date().getFullYear()&&<Shelflings key={authorId} session={session} authorId={authorId} revision={revision+savedRevision}/>}<div className="as-wrapped"><h3>{year} Author Wrapped</h3><p>{data.wrapped_active} public WIPs · {data.wrapped_completed} public manuscripts completed · {data.published} books published</p><small>Private and Under Wraps projects are not included in the shared recap.</small><button className="as-outline" onClick={share}><Share2 size={16}/> Share my Wrapped</button></div></>}{msg&&<p role="status">{msg}</p>}</div>;
}
function AuthorEmailLink({session,onLinked,authors,linked,embedded=false,initialOpen=false}:{session:ReaderSession;onLinked:(id:string)=>void;authors:PenName[];linked:PenName[];embedded?:boolean;initialOpen?:boolean}){
 const [open,setOpen]=useState(initialOpen),[email,setEmail]=useState(""),[authorId,setAuthorId]=useState(""),[search,setSearch]=useState(""),[challenge,setChallenge]=useState(""),[code,setCode]=useState(""),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[retryAt,setRetryAt]=useState(0),[now,setNow]=useState(Date.now());
 useEffect(()=>{if(!retryAt||now>=retryAt)return;const t=setTimeout(()=>setNow(Date.now()),1000);return()=>clearTimeout(t);},[retryAt,now]);
 async function request(body:Row){const response=await fetch(SUPABASE_URL+"/functions/v1/author-email-link",{method:"POST",headers:headers(session),body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Verification is unavailable. Please try again.");return result;}
 async function send(e:FormEvent){e.preventDefault();if(busy||now<retryAt||!authorId)return;setBusy(true);setError("");setMessage("");try{const result=await request({action:"send",email,author_id:authorId});setChallenge(result.challenge);setCode("");setConfirmed(false);setMessage(result.message);const time=Date.now();setNow(time);setRetryAt(time+60000);}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 async function verify(e:FormEvent){e.preventDefault();if(busy||!confirmed||!/^\d{6}$/.test(code))return;setBusy(true);setError("");try{await request({action:"verify",challenge,code,confirm:confirmed});setCode("");setChallenge("");setOpen(false);setEmail("");setSearch("");setAuthorId("");onLinked(authorId);}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 const seconds=Math.max(0,Math.ceil((retryAt-now)/1000));
 return <div className={embedded?"as-link-panel":"as-account"}><button type="button" className="as-outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><LockKeyhole size={16}/> {linked.length?"Link another pen name":"Connect approved author account"} {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>
 {open?<div className="as-form"><p>Choose the approved pen name you want to link, then verify the email on that author record. Your reader login stays the same.</p>
 <form onSubmit={send} className="as-form">
 <label className="as-field">Find your pen name<input type="search" value={search} placeholder="Search approved authors" disabled={busy} onChange={e=>{setSearch(e.target.value);setAuthorId("");setChallenge("");setCode("");setConfirmed(false);setMessage("");setError("");}}/></label>
 <label className="as-field">Approved author<select required value={authorId} disabled={busy} onChange={e=>{setAuthorId(e.target.value);setChallenge("");setCode("");setConfirmed(false);setMessage("");setError("");}}><option value="">Choose a pen name</option>{authors.filter(a=>!linked.some(l=>l.id===a.id)&&a.name.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name)).slice(0,100).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <small>Search by author name to find your approved profile. The link between your pen names is private.</small>
 <label className="as-field">Author email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>{setEmail(e.target.value);setChallenge("");setCode("");setConfirmed(false);setMessage("");setError("");}} disabled={busy}/></label>
 <button className="as-primary" disabled={busy||seconds>0||!authorId}>{busy&&!challenge?"Sending…":seconds>0?"Resend in "+seconds+"s":challenge?"Resend code":"Send verification code"}</button></form>
 {message&&<p role="status">{message} Check your inbox and spam folder.</p>}
 {challenge&&<form onSubmit={verify} className="as-form"><label className="as-field">Six-digit verification code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="000000" disabled={busy}/></label><small>Code expires after 10 minutes. Your reader login will not change.</small><Check label="Connect this author record to my current account. If it is already linked to another account, the BLK Shelf team must review it." value={confirmed} change={setConfirmed}/><button className="as-primary" disabled={busy||!confirmed||code.length!==6}>{busy?"Verifying…":"Verify & connect author account"}</button></form>}
 {error&&<p role="alert" className="as-error">{error}</p>}</div>:<small>{linked.length?"Each additional pen name needs separate email verification.":"Already an approved author? Verify your author email to connect your shelf."}</small>}</div>;
}
export function AuthorAccount({session,openAuthor,authors,startLinking=false,onVerifiedAuthorChange}:{session:ReaderSession;openAuthor:(id:string,name:string)=>void;authors:PenName[];startLinking?:boolean;onVerifiedAuthorChange?:(verified:boolean)=>void}){
 const [profiles,setProfiles]=useState<PenName[]>([]),[selected,setSelected]=useState(""),[loading,setLoading]=useState(true),[err,setErr]=useState(""),[managerOpen,setManagerOpen]=useState(false),[profilesOpen,setProfilesOpen]=useState(startLinking);
 const requestId=useRef(0);
 async function loadProfiles(preferred?:string,claim=false){
  const id=++requestId.current;setErr("");setLoading(true);
  try{
   // Read verified associations first. A failed automatic claim must not hide existing pen names.
   let next=await rpc<PenName[]>(session,"blk_author_profiles");
   if(!Array.isArray(next))throw new Error("Author profiles could not be loaded.");
   if(claim&&!next.length){
    await rpc(session,"blk_author_claim");
    next=await rpc<PenName[]>(session,"blk_author_profiles");
    if(!Array.isArray(next))throw new Error("Author profiles could not be loaded.");
   }
   if(requestId.current!==id)return;
   setProfiles(next);setSelected(current=>next.some(p=>p.id===(preferred||current))?(preferred||current):next[0]?.id||"");
   // Only a verified association qualifies for the optional reader-profile setup.
   onVerifiedAuthorChange?.(next.length>0);
   if(preferred&&next.some(p=>p.id===preferred)){setManagerOpen(true);setProfilesOpen(false);}
  }catch(e){if(requestId.current===id)setErr(errorText(e));}
  finally{if(requestId.current===id)setLoading(false);}
 }
 useEffect(()=>{void loadProfiles(undefined,true);return()=>{requestId.current++;};},[session.user.id,session.access_token]);
 const chooseProfile=(id:string)=>{setSelected(id);setManagerOpen(true);setProfilesOpen(false);};
 const toggleProfiles=()=>setProfilesOpen(value=>!value);
 const titleButton=<button type="button" className="as-outline as-profiles-toggle" aria-expanded={profilesOpen} onClick={toggleProfiles}>My Author Profiles {profilesOpen?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>;
 const link=<AuthorEmailLink key={session.user.id} session={session} authors={authors} linked={profiles} onLinked={id=>void loadProfiles(id)} embedded initialOpen={startLinking}/>;
 const panel=<div className="as-profiles-panel" aria-label="My Author Profiles">
  <div className="as-profiles-heading"><h3>My Author Profiles</h3><button type="button" className="as-outline as-refresh-profiles" onClick={()=>void loadProfiles(undefined,true)} disabled={loading} aria-label="Refresh author profiles"><RefreshCw size={16} aria-hidden="true"/> Refresh</button></div>
  {loading&&<p role="status">Loading your author profiles…</p>}
  {err&&<p role="alert" className="as-error">Unable to refresh your author profiles. {err} Use Refresh to try again.</p>}
  {!loading&&!err&&!profiles.length&&<p>No pen names linked yet. Connect an approved author account below.</p>}
  {profiles.length>0&&<><div className="as-profile-list" role="group" aria-label="Verified pen names">{profiles.map(p=><button type="button" className="as-profile-choice" key={p.id} aria-pressed={selected===p.id} onClick={()=>chooseProfile(p.id)}><span><strong>{p.name}</strong><small>Approved author</small></span><span className="as-profile-choice-state">{selected===p.id?"Managing":"Manage"}</span></button>)}</div>{profiles.length>1&&<small>Save any edits before switching pen names.</small>}</>}
  {link}
 </div>;
 if(!selected){
  if(loading&&!err)return <section className="as-account"><p role="status">Loading your Author Shelf…</p></section>;
  return <section className="as-account"><div className="as-actions">{err?titleButton:link}</div>{err&&<p role="alert" className="as-error">Could not load author profiles. <button type="button" className="as-outline" onClick={()=>void loadProfiles(undefined,true)}>Retry</button></p>}{err&&profilesOpen&&panel}</section>;
 }
 return <AuthorManager key={session.user.id+":"+selected} session={session} authorId={selected} openAuthor={openAuthor} open={managerOpen} setOpen={setManagerOpen} profilesButton={titleButton} profilesPanel={profilesOpen?panel:null}/>;

}
function AuthorAppearance({session,authorId,name,saved,loadError,onSaved,onRetry}:{session:ReaderSession;authorId:string;name:string;saved:AuthorColor|null;loadError:string;onSaved:(color:AuthorColor)=>void;onRetry:()=>void}){
 const [theme,setTheme]=useState<AuthorColor>(saved??"Espresso"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{if(saved!==null)setTheme(saved);},[saved]);
 async function save(event:FormEvent){event.preventDefault();if(saved===null||busy)return;setBusy(true);setError("");setMessage("");try{const color=validColor(await rpc<unknown>(session,"blk_author_save_theme",{p_author:authorId,p_theme:theme}));onSaved(color);setTheme(color);setMessage("Profile color saved across your Author Shelf and management area.");}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 return <form className="as-form" onSubmit={save}><h3>Profile color</h3><p>Choose a color for {name}'s Author Shelf and its management area. Your other pen names and reader profile stay unchanged.</p>{saved===null&&!loadError?<p role="status">Loading profile color…</p>:null}{loadError&&<p role="alert" className="as-error">Could not load profile color. <button type="button" className="as-outline" onClick={onRetry} disabled={busy}>Retry</button></p>}<div className="as-color-grid" role="group" aria-label="Author profile colors">{palettes.map(color=><button type="button" key={color} className="as-color-option" data-author-color={color} aria-pressed={theme===color} disabled={busy||saved===null} onClick={()=>{setTheme(color);setMessage("");}}><i aria-hidden="true"/>{color}</button>)}</div><div className="as-color-preview" data-author-color={theme}><small>Color preview</small><h3>{name}</h3><span className="as-primary">Draft Shelf</span></div><button className="as-primary" disabled={saved===null||busy||theme===saved}>{busy?"Saving…":"Save profile color"}</button>{message&&<p role="status">{message}</p>}{error&&<p role="alert" className="as-error">{error}</p>}</form>;
}
function AuthorManager({session,authorId,openAuthor,open,setOpen,profilesButton,profilesPanel}:{session:ReaderSession;authorId:string;openAuthor:(id:string,name:string)=>void;open:boolean;setOpen:(value:boolean)=>void;profilesButton:ReactNode;profilesPanel:ReactNode}){
 const [manager,setManager]=useState<Manager|null>(null),[claiming,setClaiming]=useState(true),[err,setErr]=useState(""),[section,setSection]=useState("drafts"),[editing,setEditing]=useState<Wip|null>(null),[submission,setSubmission]=useState<{kind:string;wip?:Wip}|null>(null),[receipt,setReceipt]=useState(""),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const [savedColor,setSavedColor]=useState<AuthorColor|null>(null),[colorError,setColorError]=useState("");
 const colorRequest=useRef(0);
 async function loadColor(){const id=++colorRequest.current;setColorError("");try{const value=await rpc<unknown>(null,"blk_author_get_theme",{p_author:authorId});if(id===colorRequest.current)setSavedColor(validColor(value));}catch(e){if(id===colorRequest.current)setColorError(errorText(e));}}
 useEffect(()=>{setSavedColor(null);void loadColor();return()=>{colorRequest.current++;};},[authorId]);
 function colorSaved(color:AuthorColor){colorRequest.current++;setSavedColor(color);setColorError("");}
 async function load(){setErr("");try{setManager(await rpc<Manager>(session,"blk_author_manager_for",{p_author:authorId}));setRevision(r=>r+1);}catch(e){setManager(null);setErr(errorText(e));}finally{setClaiming(false);}}
 useEffect(()=>{void load();},[session.access_token,authorId]);
 async function action(w:Wip,a:string){if(a==="remove"&&!window.confirm("Remove this WIP from your Draft Shelf?"))return;setBusy(true);try{await rpc(session,"blk_author_wip_action_for",{p_author:authorId,p_id:w.id,p_action:a});await load();}catch(e){setErr(errorText(e));}finally{setBusy(false);}}
 function changeSection(s:string){setSection(s);setEditing(null);setSubmission(null);setReceipt("");}
 if(claiming)return <section className="as-account"><p role="status">Loading Author Shelf…</p>{profilesButton}{profilesPanel}</section>;
 if(!manager)return <section className="as-account"><p role="alert" className="as-error">{err||"Author Shelf unavailable."}</p><div className="as-actions"><button className="as-outline" onClick={()=>load()}>Retry</button>{profilesButton}</div>{profilesPanel}</section>;
 return <section className="as-account" data-author-color={savedColor??"Espresso"}><AuthorColorStyles/><div className="as-manager-head"><div><h2>Manage My Author Shelf</h2><p>{manager.author.name} · Approved author</p></div><button className="as-outline" onClick={()=>setOpen(!open)} aria-expanded={open}>{open?"Close":"Manage"} {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button></div>{open&&<><div className="as-actions"><button className="as-outline" onClick={()=>openAuthor(manager.author.id,manager.author.name)}>View Author Shelf</button><button type="button" className="as-outline" onClick={()=>{void load();void loadColor();}}>Refresh</button>{profilesButton}</div>{profilesPanel}<div className="as-tabs as-manager-tabs" style={{flexWrap:"wrap"}}>{[["drafts","Drafts"],["submissions","Submissions"],["goals","Annual goals"],["writing","Writing goals"],["appearance","Profile color"],["shelflings","Shelflings"],["reading-order","Reading order"]].map(([s,l])=><button style={{flex:"1 1 28%"}} key={s} aria-pressed={section===s} onClick={()=>changeSection(s)}>{l}</button>)}</div>{err&&<p role="alert" className="as-error">{err}</p>}
 {section==="drafts"&&<>{editing?<WipEditor key={editing.id||"new"} wip={editing} author={manager.author.name} authorId={authorId} session={session} onCancel={()=>setEditing(null)} onSave={()=>{setEditing(null);void load();}}/>:<><button className="as-primary" onClick={()=>setEditing({...emptyWip})}><Plus size={16}/> Add WIP</button>{manager.wips.filter(w=>!w.published_at).length===0&&<p>Your Draft Shelf is empty. Add your first project.</p>}{manager.wips.filter(w=>!w.published_at).map((w,i)=><div className="as-manage-book" key={w.id}><Cover wip={{...w,visibility:"public"}} author={manager.author.name} session={session}/><div><h3>{w.title}</h3><small>{w.status} · {w.progress}% · {w.visibility.replace("_"," ")}</small><progress value={w.progress||0} max={100}/>{!!w.word_goal&&<WordGauge compact value={w.word_count||0} target={w.word_goal} label="Draft word goal"/>}<div className="as-actions"><button className="as-outline" onClick={()=>setEditing(w)}>Edit</button><button className="as-outline" aria-label="Move project up" disabled={busy||i===0} onClick={()=>action(w,"up")}><ChevronUp size={16}/></button><button className="as-outline" aria-label="Move project down" disabled={busy||i===manager.wips.filter(x=>!x.published_at).length-1} onClick={()=>action(w,"down")}><ChevronDown size={16}/></button><button className="as-outline" aria-label="Remove project" disabled={busy} onClick={()=>action(w,"remove")}><Trash2 size={16}/></button></div>{w.status==="Complete"&&<button className="as-primary" disabled={!!manager.submissions.find(s=>s.id===w.graduation_submission_id&&!["denied","rejected"].includes(s.status))} onClick={()=>{changeSection("submissions");setSubmission({kind:"new",wip:w});}}>Graduate to Published</button>}{w.graduation_submission_id&&<small>Submission: {manager.submissions.find(s=>s.id===w.graduation_submission_id)?.status||"Pending"}</small>}</div></div>)}</>}</>}
 {section==="submissions"&&<>{receipt&&<div className="as-receipt" role="status"><h3>Submission received</h3><p>Your request is pending team review.</p><small>Reference: {receipt}</small></div>}{submission?<Submission key={submission.kind+submission.wip?.id} kind={submission.kind} wip={submission.wip} manager={manager} session={session} onCancel={()=>setSubmission(null)} onDone={id=>{setSubmission(null);setReceipt(id);window.dispatchEvent(new Event("blk-notifications-changed"));void load();}}/>:<div className="as-actions">{[["new","Submit new book"],["book","Update existing book"],["profile","Update author profile"]].map(([k,l])=><button key={k} className="as-outline" onClick={()=>{setReceipt("");setSubmission({kind:k});}}>{l}</button>)}</div>}<h3>Submission history</h3>{!manager.submissions.length?<p>No submissions yet.</p>:<div className="as-submission-scroll" role="region" aria-label="Submission history" tabIndex={0}>{manager.submissions.map(s=><div key={s.id} className="as-submission-row"><strong>{s.title||s.kind}</strong><span>{s.kind} · {s.status}</span>{s.notes&&<small>{s.notes}</small>}</div>)}</div>}</>}
 {section==="reading-order"&&<ReadingOrderManager key={authorId} authorId={authorId} session={session} books={manager.books}/>}
 {section==="appearance"&&<AuthorAppearance key={authorId} session={session} authorId={authorId} name={manager.author.name} saved={savedColor} loadError={colorError} onSaved={colorSaved} onRetry={()=>void loadColor()}/>}
 {section==="goals"&&<Annual key={authorId} session={session} name={manager.author.name} authorId={authorId} revision={revision}/>}
 {section==="shelflings"&&<Shelflings key={authorId} session={session} authorId={authorId} revision={revision} direct onGoals={()=>changeSection("goals")}/>}
 {section==="writing"&&<WritingGoals key={authorId} session={session} authorId={authorId} revision={revision} onUpdate={()=>void load()}/>}</>}</section>;
}
export function AuthorNotices({session,openAuthor}:{session:ReaderSession;openAuthor:(id:string,name:string)=>void}){const [notices,setNotices]=useState<Row[]>([]),[open,setOpen]=useState(false),[err,setErr]=useState("");useEffect(()=>{if(new URLSearchParams(window.location.search).get("draftNotifications")==="1")setOpen(true);},[]);async function load(){try{setNotices(await rpc<Row[]>(session,"blk_author_notices"));setErr("");}catch(e){setErr(errorText(e));}}useEffect(()=>{void load();const timer=setInterval(load,60000);return()=>clearInterval(timer);},[session.access_token]);return <section className="as-account as-notices"><button className="as-notice-toggle" onClick={()=>{setOpen(!open);if(!open)void load();}} aria-expanded={open}><Bell size={19}/><strong>Draft Shelf notifications</strong><span>{notices.filter(n=>!n.read_at).length||""}</span><ChevronDown size={16}/></button>{open&&<><DraftNotificationSettings key={session.user.id} session={session}/>{err&&<p role="alert">{err}</p>}<button className="as-outline" onClick={async()=>{try{await rpc(session,"blk_author_read_notices");await load();}catch(e){setErr(errorText(e));}}}>Mark all read</button>{!notices.length&&<p>No new project updates.</p>}{notices.map(n=><button className="as-notice-item" key={n.id} onClick={()=>openAuthor(n.author_id,n.author)}><strong>{n.author} · {n.title}</strong><span>{n.kind==="milestone"?`Reached ${n.milestone}%`:n.kind==="cover"?"Cover reveal":n.kind==="reveal"?"Secret project revealed!":n.kind==="release"?"Release announcement"+(n.release_date?": "+n.release_date:""):"Now published!"}</span><small>{new Date(n.created_at).toLocaleDateString()} {n.read_at?"":"· New"}</small></button>)}</>}</section>;}