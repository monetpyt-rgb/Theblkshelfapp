"use client";
import {useEffect,useState,type FormEvent} from "react";
import {Search,UserRound,UsersRound,UserRoundPlus,ChevronRight,Check,Clock} from "lucide-react";
import {readerApi} from "@/lib/reader-api-client";
import type {ReaderSession} from "@/lib/reader-auth";
import {handlePattern} from "@/lib/shelfspace";
type Member={handle:string;name:string|null;private:boolean;accepted?:boolean};
type Relationships={mine:Member[];requests:Member[];access:Member[]};
const endpoint="/api/shelf-social";
const err=(error:unknown)=>error instanceof Error?error.message:"Please try again.";
type Open=(handle:string)=>void;
function Person({member,open}:{member:Member;open:Open}){
  return <button type="button" className="ss-social-person" onClick={()=>open(member.handle)}><span className="ss-person-icon"><UserRound size={18}/></span><span><strong>{member.name||"@"+member.handle}</strong>{member.name&&<small>@{member.handle}</small>}{member.private&&<small>Private profile</small>}</span><ChevronRight size={16}/></button>;
}
export function ProfileSearch({session,open}:{session:ReaderSession|null;open:Open}){
 const [q,setQ]=useState("");const [results,setResults]=useState<Member[]|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{let live=true;const term=q.trim().replace(/^@/,"");setResults(null);setError("");if(term.length<2){setBusy(false);return;}
 setBusy(true);const timer=setTimeout(()=>{readerApi<Member[]>(endpoint+"?q="+encodeURIComponent(term),session).then(rows=>{if(live)setResults(rows);}).catch(e=>{if(live)setError(err(e));}).finally(()=>{if(live)setBusy(false);});},250);
 return()=>{live=false;clearTimeout(timer);};},[q,session?.access_token]);
 return <section className="ss-box ss-social-search" aria-label="Find readers"><div className="ss-social-input"><Search size={20}/><input type="search" aria-label="Search reader profiles" placeholder="Find a reader by name or @username" value={q} onChange={e=>setQ(e.target.value)} maxLength={41}/></div>
 {q.trim().length>=2&&<div className="ss-social-results">{busy?<p role="status">Finding readers…</p>:error?<p role="alert">{error}</p>:results?.length?results.map(m=><Person key={m.handle} member={m} open={open}/>):results?<p>No matching profiles. For private readers, enter their exact username.</p>:null}</div>}
 </section>;
}
function useCousins(session:ReaderSession|null){
 const [data,setData]=useState<Relationships|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [revision,retry]=useState(0);
 useEffect(()=>{let live=true;setData(null);setError("");if(session)readerApi<Relationships>(endpoint,session).then(d=>{if(live)setData(d);}).catch(e=>{if(live)setError(err(e));});return()=>{live=false;};},[session?.access_token,revision]);
 async function change(handle:string,action:string){if(!session||busy)return;setBusy(true);setError("");try{setData(await readerApi<Relationships>(endpoint,session,"PUT",{handle,action}));}catch(e){setError(err(e));}finally{setBusy(false);}}
 return {data,error,busy,change,retry:()=>retry(v=>v+1)};
}
export function MyCousins({session,open}:{session:ReaderSession;open:Open}){
 const {data,error,busy,change,retry}=useCousins(session);
 return <section className="ss-box ss-cousins"><div className="ss-heading"><div><h2><UsersRound size={19}/> My Cousins {data&&<small>({data.mine.filter(m=>m.accepted).length})</small>}</h2></div><button type="button" className="ss-btn" onClick={retry}>Refresh</button></div>
 {error&&<p role="alert">{error}</p>}
 {!data&&!error?<p role="status">Loading cousins…</p>:data&&<>
 {data.requests.length>0&&<><h3>Cousin requests ({data.requests.length})</h3>{data.requests.map(m=><div className="ss-cousin-row" key={m.handle}><Person member={m} open={open}/><div className="ss-cousin-actions"><button type="button" className="ss-btn ss-primary" disabled={busy} onClick={()=>void change(m.handle,"accept")}>Accept</button><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(m.handle,"decline")}>Decline</button></div></div>)}</>}
 {data.mine.length?data.mine.map(m=><div className="ss-cousin-row" key={m.handle}><Person member={m} open={open}/>{!m.accepted&&<small>Request pending</small>}<button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(m.handle,"remove")}>{m.accepted?"Remove":"Cancel request"}</button></div>):<p>Search for readers above to add your first cousin.</p>}
 {data.access.length>0&&<details className="ss-cousin-access"><summary>Readers who added you ({data.access.length})</summary>{data.access.map(m=><div className="ss-cousin-row" key={m.handle}><Person member={m} open={open}/><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(m.handle,"revoke")}>Remove access</button></div>)}</details>}
 </>}
 </section>;
}
export function CousinButton({handle,session,owner,login,onRefresh,privateLookup=false}:{handle:string;session:ReaderSession|null;owner?:string;login:()=>void;onRefresh?:()=>void;privateLookup?:boolean}){
 const {data,error,busy,change,retry}=useCousins(session);
 const [target,setTarget]=useState<Member|null>(null);
 useEffect(()=>{let live=true;setTarget(null);if(handlePattern.test(handle)&&(!privateLookup||session))readerApi<Member[]>(endpoint+"?q="+encodeURIComponent(handle),session).then(r=>{if(live)setTarget(r.find(m=>m.handle===handle)||null);}).catch(()=>{});return()=>{live=false;};},[handle,session?.access_token,privateLookup]);
 if(handle===owner||!target)return null;
 const membership=data?.mine.find(m=>m.handle===handle);
 return <div className="ss-tools ss-cousin-cta">
 {!session?<button type="button" className="ss-btn ss-primary" onClick={login}><UserRoundPlus size={18}/> Log in to add cousin</button>:membership?.accepted?<><span className="ss-cousin-label"><Check size={16}/> Cousin</span><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(handle,"remove")}>Remove cousin</button></>:membership?<><span className="ss-cousin-label"><Clock size={16}/> Request pending</span><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(handle,"remove")}>Cancel request</button></>:<button type="button" className="ss-btn ss-primary" disabled={busy||!data} onClick={()=>void change(handle,"add")}><UserRoundPlus size={18}/>{target.private?"Request cousin":"Add cousin"}</button>}
 {privateLookup&&session&&<button type="button" className="ss-btn" onClick={()=>{retry();onRefresh?.();}}>Refresh profile</button>}
 {error&&<p role="alert">{error}</p>}
 </div>;
}
