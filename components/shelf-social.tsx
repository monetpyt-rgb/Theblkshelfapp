"use client";
import {useEffect,useState,useRef} from "react";
import {Search,UserRound,UserRoundPlus,ChevronRight,Check,Clock,ChevronDown,X} from "lucide-react";
import {readerApi} from "@/lib/reader-api-client";
import type {ReaderSession} from "@/lib/reader-auth";
import {handlePattern} from "@/lib/shelfspace";
type Member={handle:string;name:string|null;private:boolean;accepted?:boolean};
type Relationships={mine:Member[];requests:Member[];access:Member[]};
type Stats={kin:number;books:number;reviews:number;mutual:number|null};
const endpoint="/api/shelf-social";
const changed="blk-kin-changed";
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
 return <section className="ss-find-kin" aria-label="Find Your Krew"><label htmlFor="kin-search" className="ss-find-label">Find Your Krew</label><div className="ss-social-input"><Search size={19} aria-hidden="true"/><input id="kin-search" type="search" aria-label="Search reader profiles" placeholder="Name or @username" value={q} onChange={e=>setQ(e.target.value)} maxLength={41}/></div>
 {q.trim().replace(/^@/,"").length>=2&&<div className="ss-social-results">{busy?<p role="status">Finding your Krew…</p>:error?<p role="alert">{error}</p>:results?.length?results.map(m=><Person key={m.handle} member={m} open={open}/>):results?<p>No matching profiles. For private readers, enter their exact username.</p>:null}</div>}
 </section>;
}
function useKin(session:ReaderSession|null,enabled=true){
 const [data,setData]=useState<Relationships|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [revision,retry]=useState(0);const [notice,setNotice]=useState("");
 const prior=useRef<Relationships|null>(null);
 useEffect(()=>{setData(null);prior.current=null;setNotice("");},[session?.user.id]);
 useEffect(()=>{let live=true;if(session&&enabled)readerApi<Relationships>(endpoint,session).then(d=>{if(live){
  if(prior.current&&d.access.some(m=>!prior.current!.access.some(p=>p.handle===m.handle)))setNotice("You've got new Krew!");
  prior.current=d;setData(d);setError("");
 }}).catch(e=>{if(live)setError(err(e));});return()=>{live=false;};},[session?.access_token,revision,enabled]);
 useEffect(()=>{if(!session||!enabled)return;const refresh=()=>retry(v=>v+1);const visible=()=>{if(document.visibilityState==="visible")refresh();};window.addEventListener(changed,refresh);window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",visible);const timer=setInterval(visible,60000);return()=>{window.removeEventListener(changed,refresh);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",visible);clearInterval(timer);};},[session?.access_token,enabled]);
 async function change(handle:string,action:string){if(!session||busy)return;setBusy(true);setError("");try{
  const result=await readerApi<Relationships>(endpoint,session,"PUT",{handle,action});setData(result);prior.current=result;
  setNotice(action==="add"?(result.mine.find(m=>m.handle===handle)?.accepted?"You've got new Krew!":"Krew request sent."):action==="accept"?"You've got new Krew!":action==="remove"?"Krew connection updated.":action==="decline"?"Request declined.":"Profile access removed.");
  window.dispatchEvent(new Event(changed));
 }catch(e){setError(err(e));}finally{setBusy(false);}}
 return {data,error,busy,notice,change,retry:()=>retry(v=>v+1),dismiss:()=>setNotice("")};
}
function KinPanel({kin,open,close}:{kin:ReturnType<typeof useKin>;open:Open;close:()=>void}){
 const {data,error,busy,change,retry}=kin;
 const [tab,setTab]=useState<"mine"|"requests"|"access">("mine");
 return <section className="ss-kin-panel" aria-label="My Krew connections" id="my-kin-connections">
  <div className="ss-kin-panel-head"><h3>My Krew</h3><button type="button" className="ss-kin-close" aria-label="Close My Krew" onClick={close}><X size={20}/></button></div>
  <div className="ss-kin-tabs" aria-label="Krew lists"><button type="button" aria-pressed={tab==="mine"} onClick={()=>setTab("mine")}>My Krew</button><button type="button" aria-pressed={tab==="requests"} onClick={()=>setTab("requests")}>Krew Requests{data?.requests.length? <b>{data.requests.length}</b>:null}</button><button type="button" aria-pressed={tab==="access"} onClick={()=>setTab("access")}>Added You</button></div>
  {error&&<p role="alert">{error} <button type="button" className="ss-btn" onClick={retry}>Try again</button></p>}
  {!data&&!error?<p role="status">Loading your Krew…</p>:data&&<>
   {tab==="mine"&&(data.mine.length?data.mine.map(m=><div className="ss-kin-row" key={m.handle}><Person member={m} open={open}/>{!m.accepted&&<small>Request pending</small>}<button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(m.handle,"remove")}>{m.accepted?"Remove Krew":"Cancel request"}</button></div>):<p className="ss-kin-empty">Use Find Your Krew to discover readers.</p>)}
   {tab==="requests"&&(data.requests.length?data.requests.map(m=><div className="ss-kin-row" key={m.handle}><Person member={m} open={open}/><div className="ss-kin-actions"><button type="button" className="ss-btn ss-primary" disabled={busy} onClick={()=>void change(m.handle,"accept")}>Accept</button><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(m.handle,"decline")}>Decline</button></div></div>):<p className="ss-kin-empty">No pending Krew requests.</p>)}
   {tab==="access"&&(data.access.length?data.access.map(m=><div className="ss-kin-row" key={m.handle}><Person member={m} open={open}/><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(m.handle,"revoke")}>Remove access</button></div>):<p className="ss-kin-empty">No readers have added you yet.</p>)}
  </>}
 </section>;
}
function useStats(session:ReaderSession|null,address:{handle?:string;token?:string},revision:number){
 const [stats,setStats]=useState<Stats|null>(null);
 useEffect(()=>{let live=true;setStats(null);readerApi<Stats>(endpoint,session,"POST",address).then(value=>{if(live)setStats(value);}).catch(()=>{});return()=>{live=false;};},[session?.access_token,address.handle,address.token,revision]);return stats;
}
// The profile itself holds the connections entry point, not a separate dashboard bar.
export function ProfileKin({session,address={},own=false,owner,open,login}:{session:ReaderSession|null;address?:{handle?:string;token?:string};own?:boolean;owner?:string;open?:Open;login?:()=>void}){
 const [expanded,setExpanded]=useState(false);const [revision,bump]=useState(0);
 const kin=useKin(session,own);const stats=useStats(session,address,revision);
 useEffect(()=>{const refresh=()=>bump(v=>v+1);window.addEventListener(changed,refresh);window.addEventListener("focus",refresh);return()=>{window.removeEventListener(changed,refresh);window.removeEventListener("focus",refresh);};},[]);
 const ownCount=kin.data?.mine.filter(m=>m.accepted).length??stats?.kin;
 const count=(n:number|undefined)=>n===undefined?"—":n.toLocaleString();
 return <div className="ss-profile-kin">
  <div className="ss-profile-stats" aria-label="Reader profile statistics">
   {own?<button type="button" className="ss-stat-link" aria-label={count(ownCount)+" Krew — open My Krew"} aria-expanded={expanded} aria-controls={expanded?"my-kin-connections":undefined} onClick={()=>setExpanded(v=>!v)}><b>{count(ownCount)}</b> Krew <ChevronDown size={13}/>{kin.data?.requests.length? <span className="ss-kin-badge" aria-label={kin.data.requests.length+" Krew Requests"}>{kin.data.requests.length}</span>:null}</button>:<span><b>{count(stats?.kin)}</b> Krew</span>}
   <span className="ss-stat-dot" aria-hidden="true">·</span><span><b>{count(stats?.books)}</b> Books</span><span className="ss-stat-dot" aria-hidden="true">·</span><span><b>{count(stats?.reviews)}</b> Reviews</span>
  </div>
  {!own&&stats?.mutual!=null&&stats.mutual>0&&<p className="ss-mutual">{stats.mutual} Mutual Krew</p>}
  {own&&kin.notice&&<div className="ss-kin-notice" role="status">{kin.notice}<button type="button" aria-label="Dismiss notification" onClick={kin.dismiss}><X size={15}/></button></div>}
  {own&&expanded&&open&&<KinPanel kin={kin} open={open} close={()=>setExpanded(false)}/>}
  {!own&&address.handle&&login&&<KinButton handle={address.handle} session={session} owner={owner} login={login}/>}
 </div>;
}
export function KinButton({handle,session,owner,login,onRefresh,privateLookup=false}:{handle:string;session:ReaderSession|null;owner?:string;login:()=>void;onRefresh?:()=>void;privateLookup?:boolean}){
 const {data,error,busy,notice,change,retry}=useKin(session);const [target,setTarget]=useState<Member|null>(null);
 useEffect(()=>{let live=true;setTarget(null);if(handlePattern.test(handle)&&(!privateLookup||session))readerApi<Member[]>(endpoint+"?q="+encodeURIComponent(handle),session).then(r=>{if(live)setTarget(r.find(m=>m.handle===handle)||null);}).catch(()=>{});return()=>{live=false;};},[handle,session?.access_token,privateLookup]);
 if(handle===owner||!target)return null;
 const membership=data?.mine.find(m=>m.handle===handle);
 return <div className="ss-tools ss-kin-cta">
 {!session?<button type="button" className="ss-btn ss-primary" onClick={login}><UserRoundPlus size={17}/> Log in to Add Krew</button>:membership?.accepted?<><span className="ss-kin-label"><Check size={16}/> Krew</span><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(handle,"remove")}>Remove Krew</button></>:membership?<><span className="ss-kin-label"><Clock size={16}/> Request pending</span><button type="button" className="ss-btn" disabled={busy} onClick={()=>void change(handle,"remove")}>Cancel request</button></>:<button type="button" className="ss-btn ss-primary" disabled={busy||!data} onClick={()=>void change(handle,"add")}><UserRoundPlus size={17}/>{target.private?"Request Krew":"Add Krew"}</button>}
 {privateLookup&&session&&<button type="button" className="ss-btn" onClick={()=>{retry();onRefresh?.();}}>Check request</button>}
 {notice&&<p className="ss-kin-notice" role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </div>;
}
