"use client";
import { useEffect,useState,type CSSProperties,type FormEvent } from "react";
import type {ReaderSession} from "@/lib/reader-auth";
import {SUPABASE_URL,SUPABASE_ANON_KEY} from "@/lib/supabase-config";
import {localDay} from "@/lib/reading-goals";
import {collections,modelFor,stageFor,stages,goalPercent,optionKey,type ShelflingDashboard,type Shelfling} from "@/lib/shelflings";
import "./shelflings.css";
import {GoalAccordion} from "./goal-accordion";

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
function Model({species,stage=0}:{species:string;stage?:number}){
 const m=modelFor(species);if(!m)return null;
 return <div className="sl-model" role="img" aria-label={m.name+", "+stages[stage]} style={{backgroundImage:"url('/shelfling-"+m.id+".webp')",backgroundSize:`500% ${m.rows*100}%`,backgroundPosition:`${stage*25}% ${m.rows>1?100*m.row/(m.rows-1):0}%`}}/>;
}
function PetCard({pet,active}:{pet:Shelfling;active:boolean}){
 const stage=stageFor(pet.progress);return <article className="sl-pet"><Model species={pet.species} stage={stage}/><div className="sl-pet-content"><h4>{pet.name}</h4><span>{modelFor(pet.species)?.name} · {stages[stage]}</span><small>{pet.goal_label}{pet.goal_kind.startsWith("draft")?"":" · "+pet.goal_period}</small><progress aria-label={pet.name+" evolution"} value={pet.progress} max={100}/><span>{pet.progress}% evolved{pet.completed_at?" · Goal complete!":!active?" · Saved in collection":""}</span></div></article>;
}
export function Shelflings({session,authorId="",revision=0,mode}:{session:ReaderSession;authorId?:string;revision?:number|string;mode?:"writing"}){
 const [data,setData]=useState<ShelflingDashboard|null>(null),[err,setErr]=useState(""),[retry,setRetry]=useState(0),[open,setOpen]=useState(false),[goal,setGoal]=useState(""),[theme,setTheme]=useState<string>("jungle"),[species,setSpecies]=useState(""),[name,setName]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 useEffect(()=>{let active=true;setErr("");shelfRpc<ShelflingDashboard>(session,"blk_shelfling_dashboard",{p_author:authorId,p_day:localDay()}).then(d=>{if(active)setData(d);}).catch(e=>{if(active)setErr(e.message);});return()=>{active=false;};},[session.access_token,authorId,revision,retry]);
 const activeKeys=new Set((data?.options||[]).map(o=>optionKey(o.kind,o.period))), already=new Set((data?.pets||[]).map(p=>optionKey(p.goal_kind,p.goal_period)));
 const available=(data?.options||[]).filter(o=>!already.has(optionKey(o.kind,o.period)));
 const chosen=available.find(o=>optionKey(o.kind,o.period)===goal);
 const pickedCollection=collections.find(c=>c.id===theme)||collections[0];
 const current=data?.pets.filter(p=>activeKeys.has(optionKey(p.goal_kind,p.goal_period))&&!p.completed_at)||[];
 const collection=data?.pets.filter(p=>p.completed_at||!activeKeys.has(optionKey(p.goal_kind,p.goal_period)))||[];
 async function adopt(e:FormEvent){e.preventDefault();if(!chosen||!species||!name.trim()||busy)return;setBusy(true);setErr("");try{const d=await shelfRpc<ShelflingDashboard>(session,"blk_shelfling_adopt",{p_author:authorId,p_day:localDay(),p_kind:chosen.kind,p_period:chosen.period,p_species:species,p_name:name.trim()});setData(d);setOpen(false);setName("");setSpecies("");setGoal("");setNotice("Welcome to your shelf! Your new companion is ready.");}catch(e){setErr(e instanceof Error?e.message:"Could not adopt your Shelfling.");}finally{setBusy(false);}}
 return <section className="sl-section" aria-label={authorId?"Author Shelflings":"Reader Shelflings"}><GoalAccordion label={authorId?"Author Shelflings":"Reader Shelflings"} heading={<h3>My Shelflings</h3>} showLabel="View" hideLabel="Hide"
 summary={data?<span>{data.pets.length?current.length+" growing · "+collection.length+" in collection":available.length?"No Shelflings yet · "+available.length+" "+(available.length===1?"goal":"goals")+" ready":"No Shelflings yet"}</span>:err?"Shelflings unavailable. View to retry.":"Loading Shelflings…"}>
 <header className="sl-header"><p>{mode==="writing"?"Choose a Shelfling for your daily, draft, or annual writing goals.":authorId?"Your writing companions":"Your reading companions"}</p>{available.length>0&&<button className="sl-button sl-primary" type="button" onClick={()=>{setOpen(!open);setGoal(optionKey(available[0].kind,available[0].period));setNotice("");}}>{open?"Close":"Choose a Shelfling"}</button>}</header>
 {err&&<p role="alert">{err} <button className="sl-button" type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
 {notice&&<p role="status">{notice}</p>}
 {!data&&!err&&<p role="status">Loading Shelflings…</p>}
 {data&&!data.options.length&&!data.pets.length&&<p>Set a {mode==="writing"?"daily word or draft word":authorId?"word, manuscript or publishing":"reading"} goal to adopt your first Shelfling.</p>}
 {open&&available.length>0&&<form className="sl-adoption" onSubmit={adopt}><label>Grow with this goal<select value={chosen?goal:""} required onChange={e=>setGoal(e.target.value)}><option value="" disabled>Choose a goal</option>{available.map(o=><option key={optionKey(o.kind,o.period)} value={optionKey(o.kind,o.period)}>{o.label} ({o.current_value.toLocaleString()} / {o.target.toLocaleString()})</option>)}</select></label><div className="sl-theme-tabs" aria-label="Collections">{collections.map(c=><button key={c.id} type="button" className="sl-button" aria-pressed={theme===c.id} onClick={()=>{setTheme(c.id);setSpecies("");}}>{c.name}</button>)}</div><div className="sl-pick-grid">{pickedCollection.models.map(([id,label])=><button key={id} type="button" className="sl-choice" aria-pressed={species===id} onClick={()=>setSpecies(id)}><Model species={id} stage={chosen?stageFor(goalPercent(chosen.current_value,chosen.target)):0}/><span>{label}</span></button>)}</div><label>Name your Shelfling<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="A little name for your companion"/></label><button className="sl-button sl-primary" type="submit" disabled={busy||!chosen||!species||!name.trim()}>{busy?"Adopting…":"Adopt Shelfling"}</button></form>}
 {current.length>0&&<div className="sl-pet-grid">{current.map(p=><PetCard key={optionKey(p.goal_kind,p.goal_period)} pet={p} active/>)}</div>}
 {collection.length>0&&<details className="sl-collection" open={!current.length}><summary>My collection ({collection.length})</summary><div className="sl-pet-grid">{collection.map(p=><PetCard key={optionKey(p.goal_kind,p.goal_period)} pet={p} active={false}/>)}</div></details>}
 <small>Companions grow at 25%, 50%, 75% and 100%. They never regress. Your Shelflings and goals stay private.</small></GoalAccordion></section>;
}
