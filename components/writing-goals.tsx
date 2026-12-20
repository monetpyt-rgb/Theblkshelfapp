"use client";
import {useEffect,useState,type FormEvent} from "react";
import type {ReaderSession} from "@/lib/reader-auth";
import {localDay} from "@/lib/reading-goals";
import {validWords} from "@/lib/shelflings";
import {Shelflings,WordGauge,shelfRpc} from "./shelflings";
import {GoalAccordion} from "./goal-accordion";
type Draft={id:string;title:string;word_count:number;word_goal:number|null};
type Data={daily_goal:number;daily_words:number;entries:Record<string,number>;year_logged:number;drafts:Draft[]};
export function WritingGoals({session,authorId,onUpdate,revision}:{session:ReaderSession;authorId:string;onUpdate:()=>void;revision:number}){
 const [day,setDay]=useState(localDay),[data,setData]=useState<Data|null>(null),[target,setTarget]=useState(""),[draftId,setDraftId]=useState(""),[words,setWords]=useState(""),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[msg,setMsg]=useState(""),[retry,setRetry]=useState(0);
 function apply(d:Data){setData(d);setTarget(d.daily_goal?String(d.daily_goal):"");const id=d.drafts.some(w=>w.id===draftId)?draftId:d.drafts[0]?.id||"";setDraftId(id);setWords(d.entries[id]!=null?String(d.entries[id]):"");}
 useEffect(()=>{let alive=true;setData(null);setErr("");shelfRpc<Data>(session,"blk_author_writing_for",{p_author:authorId,p_day:day}).then(d=>{if(alive)apply(d);}).catch(e=>{if(alive)setErr(e.message);});return()=>{alive=false;};},[session.access_token,authorId,day,retry,revision]);
 const draft=data?.drafts.find(x=>x.id===draftId);
 async function saveGoal(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setErr("");setMsg("");try{const n=validWords(target,true);await shelfRpc(session,"blk_author_save_daily_goal",{p_author:authorId,p_goal:n});setData(v=>v?{...v,daily_goal:n}:v);setMsg("Daily goal saved.");}catch(e){setErr(e instanceof Error?e.message:"Unable to save goal.");}finally{setBusy(false);}}
 async function saveWords(e:FormEvent){e.preventDefault();if(busy||!draft)return;setBusy(true);setErr("");setMsg("");try{const d=await shelfRpc<Data>(session,"blk_author_log_words",{p_author:authorId,p_wip:draft.id,p_day:day,p_words:validWords(words)});apply(d);setMsg("Writing log and draft word count saved.");onUpdate();}catch(e){setErr(e instanceof Error?e.message:"Unable to save words.");}finally{setBusy(false);}}
 const dayLabel=day===localDay()?"today":new Date(day+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"});
 return <section className="as-form ga-writing-panel" aria-label="Author writing goals"><GoalAccordion label="Author writing goals" heading={<h3>Writing goals</h3>} bodyClassName="ga-writing-content"
 summary={data?<><span>{data.daily_words.toLocaleString()}{data.daily_goal>0?" / "+data.daily_goal.toLocaleString():""} words {dayLabel}</span><span>{data.drafts.length} active {data.drafts.length===1?"draft":"drafts"} · {data.year_logged.toLocaleString()} words logged in {day.slice(0,4)}</span></>:err?"Goals unavailable. View goals to retry.":"Loading writing progress…"}><p>Track daily writing and the word-count goal for every draft. Only you can see this log.</p><label className="as-field">Writing date<input type="date" min="2000-01-01" max={localDay()} value={day} onChange={e=>{if(e.target.value)setDay(e.target.value);}} disabled={busy}/></label>
 {err&&<p role="alert" className="as-error">{err} {!data&&<button type="button" className="as-outline" onClick={()=>setRetry(r=>r+1)}>Retry</button>}</p>}{msg&&<p role="status">{msg}</p>}
 {!data&&!err&&<p role="status">Loading writing goals…</p>}
 {data&&<><WordGauge value={data.daily_words} target={data.daily_goal} label="Words written this day"/><form className="sl-inline-form" onSubmit={saveGoal}><label className="as-field">Words per day<input type="number" min={0} max={1000000} step={1} value={target} onChange={e=>setTarget(e.target.value)} placeholder="e.g. 1000" disabled={busy}/></label><button className="as-primary" disabled={busy}>Save daily goal</button></form></>}
 <Shelflings key={authorId} session={session} authorId={authorId} revision={`${revision}:${retry}:${day}:${data?.daily_goal||0}:${data?.daily_words||0}:${data?.year_logged||0}`} mode="writing"/>
 {data&&<>
 {data.drafts.length>0?<form className="sl-log" onSubmit={saveWords}><h4>Log writing</h4><label className="as-field">Draft book<select value={draftId} onChange={e=>{setDraftId(e.target.value);setWords(data.entries[e.target.value]!=null?String(data.entries[e.target.value]):"");}} disabled={busy}>{data.drafts.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>{draft&&<WordGauge value={draft.word_count} target={draft.word_goal||0} label="Draft word goal"/>}<label className="as-field">Words written on this draft for the selected date<input type="number" min={0} max={1000000} step={1} required value={words} onChange={e=>setWords(e.target.value)} disabled={busy}/></label><small>Enter the total for the selected day, not an additional number. Updating it corrects the old entry so words are never counted twice.</small><button className="as-primary" disabled={busy||!draft||words===""}> {busy?"Saving…":"Save words"}</button></form>:<p>Add a WIP from Drafts to begin logging words.</p>}
 <h4>Draft word goals</h4>{data.drafts.map(w=><div className="sl-draft-gauge" key={w.id}><h4>{w.title}</h4><WordGauge compact value={w.word_count} target={w.word_goal||0} label="Words written"/></div>)}<p>{data.year_logged.toLocaleString()} words logged in {day.slice(0,4)}.</p></>}
 </GoalAccordion></section>;
}
