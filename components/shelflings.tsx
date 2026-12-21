"use client";
import { useEffect,useState,useRef,type CSSProperties,type FormEvent } from "react";
import type {ReaderSession} from "@/lib/reader-auth";
import {SUPABASE_URL,SUPABASE_ANON_KEY} from "@/lib/supabase-config";
import {localDay} from "@/lib/reading-goals";
import {collections,modelFor,stageFor,stages,goalPercent,optionKey,foodFor,petAppearance,SHELFLING_CARE_CHANGED,type ShelflingDashboard,type Shelfling} from "@/lib/shelflings";
import "./shelflings.css";
import {GoalAccordion} from "./goal-accordion";
import {AlertDialog,AlertDialogTrigger,AlertDialogContent,AlertDialogTitle,AlertDialogDescription,AlertDialogCancel,AlertDialogFooter} from "@/components/ui/alert-dialog";

export async function shelfRpc<T>(session:ReaderSession,name:string,body:Record<string,unknown>):Promise<T>{
 const res=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await res.json().catch(()=>null);
 if(!res.ok)throw new Error(data?.message||"Couldn't connect to your shelf. Try again.");
 return data as T;
}
export function WordGauge({value,target,label,compact=false}:{value:number;target:number;label:string;compact?:boolean}){
 const n=goalPercent(value,target);
 return <div className={"sl-gauge "+(compact?"sl-gauge-small":"")}><div className="sl-ring" style={{"--sl-percent":n+"%"} as CSSProperties} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}><span>{target>0?n+"%":"—"}</span></div><div><strong>{value.toLocaleString()}{target>0&&<small> / {target.toLocaleString()}</small>}</strong><span>{label}</span>{target>0?<small>{Math.max(target-value,0).toLocaleString()} remaining</small>:<small>Set a target</small>}</div></div>;
}
function Model({species,stage=0,label}:{species:string;stage?:number;label?:string}){
 const m=modelFor(species);if(!m)return null;
 return <div className="sl-model" role="img" aria-label={m.name+", "+(label||stages[stage])} style={{backgroundImage:"url('/shelfling-"+m.id+".webp')",backgroundSize:`500% ${m.rows*100}%`,backgroundPosition:`${stage*25}% ${m.rows>1?100*m.row/(m.rows-1):0}%`}}/>;
}
function FoodIcon({species}:{species:string}){
 const food=foodFor(species);
 return food.emoji?<span className="sl-food-emoji" aria-hidden="true">{food.emoji}</span>:<span className="sl-oil-can" aria-hidden="true"><i/></span>;
}
function ReleaseButton({pet,disabled,onRelease}:{pet:Shelfling;disabled:boolean;onRelease:(pet:Shelfling)=>Promise<void>}){
 const [confirm,setConfirm]=useState(false),[releasing,setReleasing]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 async function release(){
  if(lock.current||disabled)return;
  lock.current=true;setReleasing(true);setError("");
  try{await onRelease(pet);setConfirm(false);}
  catch(e){setError(e instanceof Error?e.message:"Could not release your Shelfling. Try again.");}
  finally{lock.current=false;setReleasing(false);}
 }
 return <AlertDialog open={confirm} onOpenChange={v=>{if(!lock.current){setConfirm(v);setError("");}}}>
  <AlertDialogTrigger asChild><button type="button" className="sl-button sl-release-trigger" disabled={disabled} aria-label={"Release "+pet.name}>Release Shelfling</button></AlertDialogTrigger>
  <AlertDialogContent className="sl-release-dialog">
   <AlertDialogTitle>Release {pet.name}?</AlertDialogTitle>
   <AlertDialogDescription>This permanently removes this Shelfling and its feeding history. Your reading and writing goals, word counts, finished books and other companions stay exactly as they are. You can adopt another Shelfling for an eligible goal later.</AlertDialogDescription>
   {error&&<p role="alert" className="sl-release-error">{error}</p>}
   <AlertDialogFooter><AlertDialogCancel disabled={releasing}>Keep Shelfling</AlertDialogCancel><button type="button" className="sl-button sl-release-confirm" disabled={releasing||disabled} onClick={release}>{releasing?"Releasing…":"Release permanently"}</button></AlertDialogFooter>
  </AlertDialogContent>
 </AlertDialog>;
}
function PetCard({pet,active,busy,onRelease}:{pet:Shelfling;active:boolean;busy:boolean;onRelease:(pet:Shelfling)=>Promise<void>}){
 const {stage,awake,garage,modelStage,mini}=petAppearance(pet),food=foodFor(pet.species);
 const state=!awake?(garage?"Parked":pet.species==="plant"?"Dormant":"Sleeping"):stage===0?(garage?"Ready to roll":pet.species==="plant"?"Awake sprout":"Awake baby"):stages[stage];
 const meal=pet.fed_today?food.action+" today!":awake?"Ready for daily care":garage?"Waiting for first oil":pet.species==="plant"?"Waiting for first watering":"Waiting for first meal";
 return <article className="sl-pet">
  <div className={"sl-pet-portrait"+(pet.fed_today?" sl-fed":"")}><div className={mini?"sl-awake-mini":""}><Model species={pet.species} stage={modelStage} label={state}/></div>{pet.fed_today?<div className="sl-food-float"><FoodIcon species={pet.species}/><span aria-hidden="true">♥</span></div>:!awake?<span className="sl-sleep-tag">{garage?"Parked":pet.species==="plant"?"Dormant":"Zzz"}</span>:null}</div>
  <div className="sl-pet-content"><h4>{pet.name}</h4><span>{modelFor(pet.species)?.name} · {state}</span><small>{pet.goal_label}{pet.goal_kind.startsWith("draft")?"":" · "+pet.goal_period}</small>
  <div className={"sl-care-badge"+(pet.fed_today?" sl-care-done":"")}><FoodIcon species={pet.species}/><div><strong>{meal}</strong><small>{food.label}</small></div></div>
  {pet.feed_count!==undefined&&pet.feed_count>0&&<small>{pet.feed_count} {pet.feed_count===1?"day":"days"} cared for</small>}
  <progress aria-label={pet.name+" evolution"} value={pet.progress} max={100}/><span>{pet.progress}% evolved{pet.completed_at?" · Goal complete!":!active?" · Saved in collection":""}</span>
  {pet.legacy_goal&&<small>Previous goal companion · daily care still available</small>}
  <ReleaseButton pet={pet} disabled={busy} onRelease={onRelease}/>
  </div></article>;
}
export function Shelflings({session,authorId="",revision=0}:{session:ReaderSession;authorId?:string;revision?:number|string;mode?:"writing"}){
 const [day,setDay]=useState(localDay);
 const [data,setData]=useState<ShelflingDashboard|null>(null),[err,setErr]=useState(""),[retry,setRetry]=useState(0),[open,setOpen]=useState(false),[goal,setGoal]=useState(""),[theme,setTheme]=useState<string>("jungle"),[species,setSpecies]=useState(""),[name,setName]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 useEffect(()=>{const refreshDay=()=>setDay(localDay());const timer=window.setInterval(refreshDay,60000);window.addEventListener("focus",refreshDay);document.addEventListener("visibilitychange",refreshDay);return()=>{clearInterval(timer);window.removeEventListener("focus",refreshDay);document.removeEventListener("visibilitychange",refreshDay);};},[]);
 useEffect(()=>{let active=true;setErr("");shelfRpc<ShelflingDashboard>(session,"blk_shelfling_dashboard",{p_author:authorId,p_day:day}).then(d=>{if(active)setData(d);}).catch(e=>{if(active)setErr(e.message);});return()=>{active=false;};},[session.access_token,authorId,revision,retry,day]);
 const activeKeys=new Set((data?.options||[]).map(o=>optionKey(o.kind,o.period))), already=new Set((data?.pets||[]).map(p=>optionKey(p.goal_kind,p.goal_period)));
 const available=(data?.options||[]).filter(o=>!already.has(optionKey(o.kind,o.period)));
 const chosen=available.find(o=>optionKey(o.kind,o.period)===goal);
 const pickedCollection=collections.find(c=>c.id===theme)||collections[0];
 const current=data?.pets.filter(p=>activeKeys.has(optionKey(p.goal_kind,p.goal_period))&&!p.completed_at)||[];
 const collection=data?.pets.filter(p=>p.completed_at||!activeKeys.has(optionKey(p.goal_kind,p.goal_period)))||[];
 async function adopt(e:FormEvent){e.preventDefault();if(!chosen||!species||!name.trim()||busy)return;setBusy(true);setErr("");try{const d=await shelfRpc<ShelflingDashboard>(session,"blk_shelfling_adopt",{p_author:authorId,p_day:day,p_kind:chosen.kind,p_period:chosen.period,p_species:species,p_name:name.trim()});setData(d);setOpen(false);setName("");setSpecies("");setGoal("");setNotice("Welcome to your shelf! Complete your daily goal to wake and care for your companion.");window.dispatchEvent(new Event(SHELFLING_CARE_CHANGED));}catch(e){setErr(e instanceof Error?e.message:"Could not adopt your Shelfling.");}finally{setBusy(false);}}
 async function checkIn(){if(busy||!data?.care||data.care.day!==day||data.care.complete)return;setBusy(true);setErr("");try{const d=await shelfRpc<ShelflingDashboard>(session,"blk_reader_reading_checkin",{p_day:day});setData(d);setNotice("Reading check-in saved. Your daily care is recorded.");window.dispatchEvent(new Event(SHELFLING_CARE_CHANGED));}catch(e){setErr(e instanceof Error?e.message:"Could not save your reading check-in.");}finally{setBusy(false);}}
 async function releasePet(pet:Shelfling){
  if(busy)throw new Error("Please wait for the current change to finish.");
  setBusy(true);setErr("");setNotice("");
  try{
   const removed=await shelfRpc<boolean>(session,"blk_shelfling_release",{p_author:authorId,p_kind:pet.goal_kind,p_period:pet.goal_period,p_created_at:pet.created_at});
   setData(v=>v?{...v,pets:v.pets.filter(p=>!(p.goal_kind===pet.goal_kind&&p.goal_period===pet.goal_period&&p.created_at===pet.created_at))}:v);
   setRetry(v=>v+1);window.dispatchEvent(new Event(SHELFLING_CARE_CHANGED));
   setNotice(removed?pet.name+" has been released. Your goals are unchanged.":"This Shelfling is no longer on your shelf. Your goals are unchanged.");
  }finally{setBusy(false);}
 }
 const care=data?.care?.day===day?data.care:undefined;
 const alreadyCared=!!care&&!!data?.pets.some(p=>p.fed_today);
 return <section className="sl-section" aria-label={authorId?"Author Shelflings":"Reader Shelflings"}>
 {!authorId&&<div className="sl-daily-care"><div><h4>Daily reading check-in</h4><p>{care?.complete?"Today's reading is done! Daily care is recorded.":"Read today? Check in to wake and feed your companions."}</p></div><button type="button" className="sl-button sl-primary" disabled={!care||care.complete||busy} onClick={checkIn}>{care?.complete?"✓ Read today":busy?"Saving…":"I read today"}</button>{err&&<p role="alert">{err} <button className="sl-button" type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}</div>}
 <GoalAccordion label={authorId?"Author Shelflings":"Reader Shelflings"} heading={<h3>My Shelflings</h3>} showLabel="View" hideLabel="Hide"
 summary={data?<><span>{data.pets.length?current.length+" growing · "+collection.length+" in collection":available.length?"No Shelflings yet · "+available.length+" "+(available.length===1?"goal":"goals")+" ready":"No Shelflings yet"}</span>{alreadyCared&&<span>Daily care earned today</span>}</>:err?"Shelflings unavailable. View to retry.":"Loading Shelflings…"}>
 <header className="sl-header"><p>{authorId?"Choose a companion for a draft or annual goal. Complete your daily word target to care for them.":"Choose a companion for a monthly or annual book goal. Check in daily to care for them."}</p>{available.length>0&&<button className="sl-button sl-primary" type="button" onClick={()=>{setOpen(!open);setGoal(optionKey(available[0].kind,available[0].period));setNotice("");}}>{open?"Close":"Choose a Shelfling"}</button>}</header>
 {authorId&&care&&<div className="sl-daily-care"><div><h4>Daily writing care</h4><p>{care.complete?"Daily word goal reached! Daily care is recorded.":care.rest_day?"Rest day — relax. Your companion is safe and reminders are paused.":alreadyCared?"Daily care already earned today.":care.target>0?Math.min(care.value,care.target).toLocaleString()+" / "+care.target.toLocaleString()+" words toward today's meal.":"Set a daily word goal in Writing goals to feed your companions."}</p></div></div>}
 {err&&<p role="alert">{err} <button className="sl-button" type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
 {notice&&<p role="status">{notice}</p>}
 {!data&&!err&&<p role="status">Loading Shelflings…</p>}
 {data&&!data.options.length&&!data.pets.length&&<p>Set a {authorId?"draft, annual word, manuscript or publishing":"monthly or annual book"} goal to adopt your first Shelfling.</p>}
 {open&&available.length>0&&<form className="sl-adoption" onSubmit={adopt}><label>Grow with this goal<select value={chosen?goal:""} required onChange={e=>setGoal(e.target.value)}><option value="" disabled>Choose a goal</option>{available.map(o=><option key={optionKey(o.kind,o.period)} value={optionKey(o.kind,o.period)}>{o.label} ({o.current_value.toLocaleString()} / {o.target.toLocaleString()})</option>)}</select></label><div className="sl-theme-tabs" aria-label="Collections">{collections.map(c=><button key={c.id} type="button" className="sl-button" aria-pressed={theme===c.id} onClick={()=>{setTheme(c.id);setSpecies("");}}>{c.name}</button>)}</div><div className="sl-pick-grid">{pickedCollection.models.map(([id,label])=><button key={id} type="button" className="sl-choice" aria-pressed={species===id} onClick={()=>setSpecies(id)}><Model species={id} stage={0}/><span>{label}</span></button>)}</div><label>Name your Shelfling<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="A little name for your companion"/></label><button className="sl-button sl-primary" type="submit" disabled={busy||!chosen||!species||!name.trim()}>{busy?"Adopting…":"Adopt Shelfling"}</button></form>}
 {current.length>0&&<div className="sl-pet-grid">{current.map(p=><PetCard key={optionKey(p.goal_kind,p.goal_period)+"|"+p.created_at} pet={p} active busy={busy} onRelease={releasePet}/>)}</div>}
 {collection.length>0&&<details className="sl-collection" open={!current.length}><summary>My collection ({collection.length})</summary><div className="sl-pet-grid">{collection.map(p=><PetCard key={optionKey(p.goal_kind,p.goal_period)+"|"+p.created_at} pet={p} active={false} busy={busy} onRelease={releasePet}/>)}</div></details>}
 <small>Daily care wakes your companion and keeps them happy. Evolution is earned only through your {authorId?"draft and annual":"book"} goals at 25%, 50%, 75% and 100%. Missing a day never takes away progress. Your Shelflings and care history stay private.</small></GoalAccordion></section>;
}
