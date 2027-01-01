"use client";
import {useEffect,useState,useCallback,type ChangeEvent} from "react";
import {BookOpen,ChevronLeft,ChevronRight,Lock,MessageCircle,Plus,Smile,Users,Vote,Clock,Check,Image as ImageIcon} from "lucide-react";
import {readerApi} from "@/lib/reader-api-client";
import type {ReaderSession} from "@/lib/reader-auth";
import "./krew-rooms.css";

export const moods=["Emotionally Damaged 😭","In a Book Hangover 🫠","My Book Bae Is Toxic 🚩","Reading Instead of Adulting 📚","In My Villain Era 😈","On a Fictional Baecation 💋","Unavailable, Plot Thickening 🤫","This Author Owes Me Therapy 🥴","Fighting for My Life in These Pages 😩","In a Reading Slump 💤"];
const covers=["Espresso","Rosewood","Emerald","Lavender"];
type Book={id:string;title:string;author:string;cover:string};
type Mood={text:string;expiresAt:string|null}|null;
type Room={id:string;name:string;bookId:string;cover:string;deadline:string|null;host:string;accepted:boolean;owner:boolean;members:number|null};
type Member={handle:string;name:string;accepted:boolean;progress:number|null};
type RoomDetail=Omit<Room,"members"|"host"|"accepted">&{progress:number;chapter:number;members:Member[];posts:{id:string;handle:string;text:string;createdAt:string}[];locked:boolean;choices:{bookId:string;votes:number;mine:boolean}[]};
export type Transport=<T>(action:string,args?:Record<string,unknown>)=>Promise<T>;
const endpoint="/api/krew-rooms";
const errorText=(e:unknown)=>e instanceof Error?e.message:"Please try again.";
function useTransport(session:ReaderSession|null,demo?:Transport):Transport {
 return useCallback(<T,>(action:string,args:Record<string,unknown>={})=>demo?demo<T>(action,args):readerApi<T>(endpoint,session,"POST",{action,...args}),[session?.access_token,demo]);
}
export function KrewMood({session,own,handle,demo}:{session:ReaderSession|null;own?:boolean;handle?:string;demo?:Transport}){
 const api=useTransport(session,demo);
 const [mood,setMood]=useState<Mood>(null),[editing,edit]=useState(false),[draft,setDraft]=useState(""),[day,setDay]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const active=!!session||!!demo;
 useEffect(()=>{let live=true;setMood(null);setError("");if(active&&(own||handle))api<Mood>("mood-get",{handle:own?null:handle}).then(v=>{if(live)setMood(v)}).catch(e=>{if(live&&own)setError(errorText(e))});return()=>{live=false}},[api,active,own,handle]);
 useEffect(()=>{if(!mood?.expiresAt)return;const left=new Date(mood.expiresAt).getTime()-Date.now();if(left<=0){setMood(null);return;}const t=setTimeout(()=>setMood(null),left);return()=>clearTimeout(t)},[mood]);
 async function save(text:string){setBusy(true);setError("");try{setMood(await api<Mood>("mood-set",{text,day}));edit(false)}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 if(!active||(!own&&!mood))return null;
 return <div className="kr-mood">
 <div className="kr-row"><span className="kr-label"><Smile size={16}/> Currently in My Feelings</span>{own&&<button type="button" className="ss-btn kr-small" onClick={()=>{setDraft(mood?.text||"");setDay(!!mood?.expiresAt);edit(v=>!v)}}>{editing?"Cancel":mood?"Change":"Set mood"}</button>}</div>
 {mood?<p className="kr-mood-value">{mood.text}</p>:own&&<p className="kr-muted">What's the reading mood today?</p>}
 {own&&mood?.expiresAt&&<small className="kr-muted"><Clock size={12}/> Clears in 24 hours after setting</small>}
 {editing&&own&&<div className="kr-mood-editor">
 <div className="kr-mood-list">{moods.map(m=><button key={m} type="button" className="kr-choice" aria-pressed={m===draft} onClick={()=>setDraft(m)}>{m}{draft===m&&<Check size={15}/>}</button>)}</div>
 <label>Or set your own mood<input maxLength={64} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="One more chapter…"/></label>
 <label className="kr-check"><input type="checkbox" checked={day} onChange={e=>setDay(e.target.checked)}/> Automatically clear after 24 hours</label>
 <p className="kr-muted">Only you and approved Krew can see this status.</p>
 <div className="kr-buttons"><button className="ss-btn ss-primary" disabled={busy||!draft.trim()} type="button" onClick={()=>void save(draft.trim())}>Save mood</button>{mood&&<button className="ss-btn" disabled={busy} type="button" onClick={()=>void save("")}>Clear mood</button>}</div>
 </div>}{error&&own&&<p role="alert">{error}</p>}</div>
}
function Cover({cover}:{cover:string}){
 return <div className="kr-cover" data-cover={cover.startsWith("data:")?"photo":cover} style={cover.startsWith("data:image/jpeg;base64,")?{backgroundImage:`url("${cover}")`}:undefined}><BookOpen size={25}/></div>;
}
async function roomPhoto(file:File){if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12000000)throw Error("Choose a JPG, PNG or WebP under 12 MB.");const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();const cv=document.createElement("canvas");cv.width=640;cv.height=260;const ctx=cv.getContext("2d");if(!ctx)throw Error("Couldn't resize photo.");const s=Math.max(cv.width/img.width,cv.height/img.height);ctx.drawImage(img,(cv.width-img.width*s)/2,(cv.height-img.height*s)/2,img.width*s,img.height*s);for(const q of [.8,.6,.4,.25]){const d=cv.toDataURL("image/jpeg",q);if(d.length<=100000)return d}throw Error("Choose a simpler photo.")}finally{URL.revokeObjectURL(url)}}
function BookPicker({books,value,change,label="Choose a book"}:{books:Book[];value:string;change:(id:string)=>void;label?:string}){
 const [q,setQ]=useState("");const chosen=books.find(b=>b.id===value);const results=books.filter(b=>(b.title+" "+b.author).toLowerCase().includes(q.trim().toLowerCase())).slice(0,8);
 return <div className="kr-picker"><label>{label}<input type="search" value={q} placeholder={chosen?chosen.title:"Search title or author…"} onChange={e=>setQ(e.target.value)}/></label>{chosen&&<div className="kr-selected">{chosen.cover&&<img src={chosen.cover} alt=""/>}<div><strong>{chosen.title}</strong><small>{chosen.author}</small></div><button className="ss-btn kr-small" type="button" onClick={()=>change("")}>Change</button></div>}{q.trim()&&<div className="kr-results">{results.length?results.map(b=><button type="button" key={b.id} onClick={()=>{change(b.id);setQ("")}}>{b.cover&&<img src={b.cover} alt=""/>}<span>{b.title}<small>{b.author}</small></span></button>):<p>No matching books.</p>}</div>}</div>
}
function CreateRoom({books,api,done,cancel}:{books:Book[];api:Transport;done:()=>void;cancel:()=>void}){
 const [name,setName]=useState(""),[bookId,setBook]=useState(""),[deadline,setDeadline]=useState(""),[cover,setCover]=useState("Espresso"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function photo(e:ChangeEvent<HTMLInputElement>){const f=e.target.files?.[0];if(!f)return;setBusy(true);try{setCover(await roomPhoto(f));setError("")}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 return <form className="kr-form" onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");try{await api("create",{name:name.trim(),bookId,deadline,cover});done()}catch(e){setError(errorText(e))}finally{setBusy(false)}}}>
 <h3>Create a reading room</h3><label>Room name<input value={name} maxLength={60} required placeholder="The Messy Readers Club" onChange={e=>setName(e.target.value)}/></label>
 <BookPicker books={books} value={bookId} change={setBook}/><label>Finish by (optional)<input type="date" value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
 <label>Room cover</label><div className="kr-swatches">{covers.map(c=><button type="button" key={c} aria-label={c} aria-pressed={cover===c} onClick={()=>setCover(c)}><Cover cover={c}/></button>)}</div>
 <label className="kr-file"><ImageIcon size={16}/> Upload a cover photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={photo}/></label>{cover.startsWith("data:")&&<Cover cover={cover}/>}
 <p className="kr-muted"><Lock size={14}/> Invite-only. You'll choose Krew members after creating your room.</p>
 {error&&<p role="alert">{error}</p>}<div className="kr-buttons"><button type="submit" className="ss-btn ss-primary" disabled={busy||!bookId||!name.trim()}>Create room</button><button type="button" className="ss-btn" onClick={cancel}>Cancel</button></div>
 </form>
}
function Detail({id,api,books,krew,back}:{id:string;api:Transport;books:Book[];krew:()=>Promise<{handle:string;name:string|null;accepted?:boolean}[]>;back:()=>void}){
 const [data,s]=useState<RoomDetail|null>(null),[tab,setTab]=useState("discussion"),[chapter,setChapter]=useState(0),[progress,setProgress]=useState(0),[reached,setReached]=useState(0),[post,setPost]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[invite,setInvite]=useState(""),[friends,setFriends]=useState<{handle:string;name:string|null;accepted?:boolean}[]>([]),[pick,setPick]=useState(""),[poll,setPoll]=useState<string[]>([]);
 useEffect(()=>{let live=true;api<RoomDetail>("detail",{id,chapter}).then(v=>{if(live){s(v);setProgress(v.progress);setReached(v.chapter);setError("")}}).catch(e=>{if(live)setError(errorText(e))});return()=>{live=false}},[api,id,chapter,revision]);
 useEffect(()=>{let live=true;if(data?.owner&&tab==="members")krew().then(v=>{if(live)setFriends(v.filter(f=>f.accepted))}).catch(e=>{if(live)setError(errorText(e))});return()=>{live=false}},[data?.owner,tab,krew]);
 useEffect(()=>{const t=setInterval(()=>{if(document.visibilityState==="visible")setRevision(v=>v+1)},45000);return()=>clearInterval(t)},[]);
 async function act(action:string,args:Record<string,unknown>={},message=""){setBusy(true);setError("");setNotice("");try{await api(action,{id,...args});setRevision(v=>v+1);setNotice(message);return true}catch(e){setError(errorText(e));return false}finally{setBusy(false)}}
 const book=books.find(b=>b.id===data?.bookId);
 const title=(id:string)=>books.find(b=>b.id===id)?.title||"Catalog book";
 if(!data)return <><button className="ss-btn" onClick={back}><ChevronLeft size={16}/> Rooms</button><p role={error?"alert":"status"}>{error||"Opening room…"}</p></>;
 const active=data.members.filter(m=>m.accepted),avg=active.length?Math.round(active.reduce((a,m)=>a+(m.progress||0),0)/active.length):0;
 return <div className="kr-detail">
 <button type="button" className="ss-btn kr-small" onClick={back}><ChevronLeft size={15}/> All rooms</button>
 <div className="kr-room-header"><Cover cover={data.cover}/><div><small className="kr-muted"><Lock size={13}/> Private room</small><h3>{data.name}</h3><small>{active.length} {active.length===1?"member":"members"}</small></div></div>
 <div className="kr-book">{book?.cover&&<img src={book.cover} alt=""/>}<div><small className="kr-label">Currently reading</small><strong>{book?.title||"Catalog book"}</strong><small>{book?.author}</small>{data.deadline&&<small>Finish by {new Date(data.deadline+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</small>}</div></div>
 <div className="kr-progress"><span>Group progress</span><strong>{avg}%</strong><progress value={avg} max={100}/></div>
 <div className="kr-tabs">{[["discussion","Discussions",MessageCircle],["members","Krew",Users],["poll","Next read",Vote]].map(([key,label,Icon])=>{const I=Icon as typeof Users;return <button key={key as string} type="button" aria-pressed={tab===key} onClick={()=>setTab(key as string)}><I size={16}/>{label as string}</button>})}</div>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {tab==="discussion"&&<div className="kr-pane"><h4>Chapter discussions</h4><p className="kr-muted">Discussions unlock as you finish each chapter. No accidental spoilers!</p>
 <label>Discussion chapter<select value={chapter} onChange={e=>setChapter(Number(e.target.value))}>{Array.from({length:Math.max(1,data.chapter+2)},(_,i)=><option key={i} value={i}>{i===0?"Before reading":`Chapter ${i}${i>data.chapter?" · Locked":""}`}</option>)}</select></label>
 {data.locked?<div className="kr-locked"><Lock size={26}/><strong>Chapter locked</strong><p>Update your reading progress to unlock this discussion.</p></div>:<><div className="kr-posts">{data.posts.length?data.posts.map(p=><article key={p.id}><strong>@{p.handle}</strong><p>{p.text}</p></article>):<p className="kr-muted">No comments yet. Start the conversation!</p>}</div><form onSubmit={async e=>{e.preventDefault();if(await act("post",{chapter,text:post.trim()},"Comment posted."))setPost("")}}><label>Join the discussion<textarea rows={3} value={post} maxLength={1500} onChange={e=>setPost(e.target.value)} placeholder="What did you think?"/></label><button className="ss-btn ss-primary" disabled={busy||!post.trim()}>Post comment</button></form></>}
 <button type="button" className="ss-btn" onClick={()=>setTab("members")}>Update my reading progress <ChevronRight size={15}/></button></div>}
 {tab==="members"&&<div className="kr-pane"><h4>My reading progress</h4><label>Percentage read: {progress}%<input type="range" min={0} max={100} value={progress} onChange={e=>setProgress(Number(e.target.value))}/></label><label>Chapters finished<input type="number" min={0} max={999} value={reached} onChange={e=>setReached(Number(e.target.value))}/></label><button className="ss-btn ss-primary" disabled={busy||!Number.isInteger(reached)||reached<0||reached>999} onClick={()=>void act("progress",{progress,chapter:reached},"Progress saved.")}>Save progress</button><h4>Your Krew</h4>
 {data.members.map(m=><div className="kr-member" key={m.handle}><span className="kr-initial">{(m.name||m.handle)[0].toUpperCase()}</span><div><strong>{m.name||m.handle}</strong><small>@{m.handle}</small></div>{m.accepted?<span>{m.progress||0}%</span>:<small>Invited</small>}</div>)}
 {data.owner&&<form onSubmit={async e=>{e.preventDefault();if(await act("invite",{handle:invite},"Krew invitation sent."))setInvite("")}}><label>Invite Krew<select value={invite} onChange={e=>setInvite(e.target.value)}><option value="">Choose a Krew member</option>{friends.filter(f=>!data.members.some(m=>m.handle===f.handle)).map(f=><option key={f.handle} value={f.handle}>{f.name||"@"+f.handle}</option>)}</select></label><button className="ss-btn ss-primary" disabled={busy||!invite}>Invite</button></form>}{!data.owner&&<button type="button" className="ss-btn" disabled={busy} onClick={async()=>{if(await act("leave"))back()}}>Leave room</button>}</div>}
 {tab==="poll"&&<div className="kr-pane"><h4>Vote on the next read</h4>{data.choices.length?data.choices.map(c=><button type="button" key={c.bookId} className="kr-choice" aria-pressed={c.mine} disabled={busy} onClick={()=>void act("vote",{bookId:c.bookId},"Vote saved.")}><span>{title(c.bookId)}</span><small>{c.votes} {c.votes===1?"vote":"votes"} {c.mine?"✓":""}</small></button>):data.owner?<><p className="kr-muted">Choose 2–5 books for your Krew to vote on.</p>{poll.map(b=><div className="kr-row" key={b}>{title(b)}<button className="ss-btn kr-small" onClick={()=>setPoll(v=>v.filter(x=>x!==b))}>Remove</button></div>)}{poll.length<5&&<><BookPicker books={books.filter(b=>!poll.includes(b.id))} value={pick} change={setPick}/><button className="ss-btn" disabled={!pick} onClick={()=>{setPoll(v=>[...v,pick]);setPick("")}}>Add choice</button></>}<button type="button" className="ss-btn ss-primary" disabled={busy||poll.length<2} onClick={()=>void act("poll",{books:poll},"Poll open!")}>Open poll</button></>:<p className="kr-muted">Your host hasn't started a poll yet.</p>}</div>}
 </div>
}
export function KrewRooms({session,books,demo,demoKrew}:{session:ReaderSession|null;books:Book[];demo?:Transport;demoKrew?:{handle:string;name:string|null;accepted?:boolean}[]}){
 const api=useTransport(session,demo);const [rooms,setRooms]=useState<Room[]|null>(null),[expanded,setExpanded]=useState(false),[creating,setCreating]=useState(false),[selected,setSelected]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const refresh=()=>setRevision(v=>v+1);
 const krew=useCallback(()=>demo?Promise.resolve(demoKrew||[]):readerApi<{mine:{handle:string;name:string|null;accepted?:boolean}[]}>("/api/shelf-social",session).then(v=>v.mine),[session?.access_token,demo,demoKrew]);
 useEffect(()=>{let live=true;if(session||demo)api<Room[]>("list").then(v=>{if(live){setRooms(v);setError("")}}).catch(e=>{if(live)setError(errorText(e))});return()=>{live=false}},[api,revision,session?.user.id,demo]);
 async function respond(id:string,action:string){setBusy(true);try{await api(action,{id});refresh();if(action==="accept")setSelected(id)}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 return <section className="kr-rooms" aria-label="Krew Reading Rooms">
 <button className="kr-rooms-head" type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><span className="kr-room-icon"><BookOpen size={25}/></span><span><strong>Krew Reading Rooms</strong><small>{rooms?.filter(r=>!r.accepted).length?`${rooms.filter(r=>!r.accepted).length} pending invite(s) · `:""}Read together, without spoilers.</small></span><ChevronRight size={20} className={expanded?"kr-rotate":""}/></button>
 {expanded&&<div className="kr-content">{selected?<Detail key={selected} id={selected} api={api} books={books} krew={krew} back={()=>{setSelected("");refresh()}}/>:creating?<CreateRoom api={api} books={books} cancel={()=>setCreating(false)} done={()=>{setCreating(false);refresh()}}/>:<>
 <div className="kr-row"><h3>Your rooms</h3><button className="ss-btn ss-primary" onClick={()=>setCreating(true)}><Plus size={15}/> New room</button></div>
 {error&&<p role="alert">{error} <button className="ss-btn" onClick={refresh}>Try again</button></p>}
 {rooms===null&&!error?<p role="status">Loading rooms…</p>:rooms?.length?rooms.map(r=><div className="kr-room-tile" key={r.id}><Cover cover={r.cover}/><div><strong>{r.name}</strong><small>{books.find(b=>b.id===r.bookId)?.title||"Catalog book"}</small><small>{r.accepted?`${r.members} member(s)`:`Invited by @${r.host}`}</small>{!r.accepted&&<div className="kr-buttons"><button className="ss-btn ss-primary" disabled={busy} onClick={()=>void respond(r.id,"accept")}>Accept</button><button className="ss-btn" disabled={busy} onClick={()=>void respond(r.id,"leave")}>Decline</button></div>}</div>{r.accepted&&<button className="ss-btn kr-small" aria-label={"Open "+r.name} onClick={()=>setSelected(r.id)}>Open <ChevronRight size={14}/></button>}</div>):<div className="kr-locked"><BookOpen size={28}/><strong>Make room for your Krew.</strong><p>Set up your first private buddy read.</p></div>}
 </>}</div>}
 </section>
}
