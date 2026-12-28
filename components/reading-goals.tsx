"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BookOpen, CalendarDays, CircleCheck, Eye, LockKeyhole, Pencil, Trophy, UsersRound } from "lucide-react";
import { readerApi } from "@/lib/reader-api-client";
import { Shelflings } from "./shelflings";
import { GoalAccordion } from "./goal-accordion";
import type { ReaderSession } from "@/lib/reader-auth";
import { goalKeys, goalLimits, localDay, readingSummary, type GoalBook, type GoalData, type Goals, type GoalSummary } from "@/lib/reading-goals";

const api="/api/reader-goals";
const names={monthlyBooks:"Monthly books",yearlyBooks:"Yearly books",monthlyAuthors:"Monthly new authors",yearlyAuthors:"Yearly new authors"} as const;

function GoalMeter({label,value,target,author=false}:{label:string;value:number|null;target:number;author?:boolean}) {
  const reached=target>0 && value!==null && value>=target;
  return <div className="ss-goal-meter">
    <div className="ss-goal-label">{author?<UsersRound size={16}/>:<BookOpen size={16}/>}<span>{label}</span>{reached&&<CircleCheck size={17} aria-label="Goal reached"/>}</div>
    <strong>{value===null?"—":value}{target>0&&<small> / {target}</small>}</strong>
    {target>0&&value!==null?<progress value={Math.min(value,target)} max={target} aria-label={label}/>:<small>{target===0?"No target set":"Loading catalog…"}</small>}
  </div>;
}
function ReadingProgressSummary({summary,authorsReady=true}:{summary:Omit<GoalSummary,"undatedBooks">;authorsReady?:boolean}) {
 const books=(value:number,target:number)=>value.toLocaleString()+(target>0?" / "+target.toLocaleString():"");
 return <><span>{books(summary.monthlyBooks,summary.goals.monthlyBooks)} books this month · {books(summary.yearlyBooks,summary.goals.yearlyBooks)} this year</span>{authorsReady&&<span>{books(summary.yearlyAuthors,summary.goals.yearlyAuthors)} new {summary.yearlyAuthors===1&&summary.goals.yearlyAuthors===0?"author":"authors"} this year</span>}</>;
}
function GoalOverview({summary,authorsReady=true}:{summary:Omit<GoalSummary,"undatedBooks">;authorsReady?:boolean}) {
  const today=new Date();
  const month=today.toLocaleDateString(undefined,{month:"long"});
  return <>
    <div className="ss-goal-period"><CalendarDays size={17}/>{month}</div>
    <div className="ss-goal-grid">
      <GoalMeter label="Books read" value={summary.monthlyBooks} target={summary.goals.monthlyBooks}/>
      <GoalMeter label="New authors" author value={authorsReady?summary.monthlyAuthors:null} target={summary.goals.monthlyAuthors}/>
    </div>
    <div className="ss-goal-period"><CalendarDays size={17}/>{today.getFullYear()}</div>
    <div className="ss-goal-grid">
      <GoalMeter label="Books read" value={summary.yearlyBooks} target={summary.goals.yearlyBooks}/>
      <GoalMeter label="New authors" author value={authorsReady?summary.yearlyAuthors:null} target={summary.goals.yearlyAuthors}/>
    </div>
    <div className="ss-goal-period"><Trophy size={18}/>Most-read authors <small>All time</small></div>
    {!authorsReady?<p className="ss-goal-note">Loading the book catalog…</p>:
      summary.topAuthors.length?<ol className="ss-goal-authors">{summary.topAuthors.map(({name,count},i)=><li key={name+":"+i}><span className="ss-goal-rank">{i+1}</span><span>{name}</span><strong>{count} {count===1?"book":"books"}</strong></li>)}</ol>:
        <p className="ss-goal-note">Your most-read authors will appear as you mark books Read.</p>}
  </>;
}

export function ReadingGoals({session,books,saved}:{session:ReaderSession;books:GoalBook[];saved:Record<string,string>}) {
  const [data,setData]=useState<GoalData|null>(null);
  const [problem,setProblem]=useState("");
  const [notice,setNotice]=useState("");
  const [draft,setDraft]=useState<Goals|null>(null);
  const [dateEditor,setDateEditor]=useState(false);
  const [selected,setSelected]=useState("");
  const [date,setDate]=useState("");
  const [busy,setBusy]=useState(false);
  const [revision,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    setProblem("");
    readerApi<GoalData>(api,session).then(v=>{if(active)setData(v);}).catch(e=>{if(active)setProblem(e instanceof Error?e.message:"Couldn't open your reading goals.");});
    return ()=>{active=false;};
  },[session.access_token,saved,revision]);
  const summary=useMemo(()=>data?readingSummary(data,books):null,[data,books]);
  const byId=useMemo(()=>new Map(books.map(b=>[b.id,b])),[books]);
  const finished=useMemo(()=>[...(data?.completions||[])].sort((a,b)=>Number(Boolean(a.completedOn))-Number(Boolean(b.completedOn)) || (byId.get(a.bookId)?.title||"").localeCompare(byId.get(b.bookId)?.title||"")),[data,byId]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!draft||busy)return;
    setBusy(true);setProblem("");setNotice("");
    try{setData(await readerApi<GoalData>(api,session,"PUT",{action:"targets",goals:draft}));setDraft(null);setNotice("Reading goals saved.");}
    catch(e){setProblem(e instanceof Error?e.message:"Couldn't save your goals.");}
    finally{setBusy(false);}
  }
  function choose(id:string) {
    setSelected(id);setDate(finished.find(b=>b.bookId===id)?.completedOn||"");
  }
  async function saveDate(event:{preventDefault:()=>void},clear=false) {
    event.preventDefault();if(!selected||busy||(!clear&&!date))return;
    setBusy(true);setProblem("");setNotice("");
    try{setData(await readerApi<GoalData>(api,session,"PUT",{action:"date",bookId:selected,completedOn:clear?null:date}));setDateEditor(false);setNotice(clear?"Finish date cleared.":"Finish date saved.");setSelected("");setDate("");}
    catch(e){setProblem(e instanceof Error?e.message:"Couldn't save that finish date.");}
    finally{setBusy(false);}
  }
  return <section className="ss-box ss-goals" aria-label="Reading goals">
    <GoalAccordion label="Reading goals" heading={<><p className="eyebrow">{data?.goals.shared?"Shared with profile visitors":"Private by default"}</p><h2>Reading goals</h2></>}
      summary={summary?<ReadingProgressSummary summary={summary} authorsReady={books.length>0||!data?.completions.length}/>:problem?"Goals unavailable. View goals to retry.":"Loading reading progress…"}>
      {data&&!draft?<div className="ga-actions"><button type="button" className="ss-btn ss-primary" onClick={()=>{setDraft({...data.goals});setNotice("");}}><Pencil size={15}/> Edit goals</button></div>:null}
    {problem&&<p role="alert">{problem} {!data&&<button type="button" className="ss-btn" onClick={()=>retry(v=>v+1)}>Try again</button>}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!data&&!problem?<p role="status">Loading reading goals…</p>:null}
    {draft&&<form className="ss-edit ss-goal-editor" onSubmit={save}>
      <div className="ss-goal-grid">{goalKeys.map(key=><label key={key}>{names[key]}<input type="number" min={0} max={goalLimits[key]} step={1} value={draft[key]||""} placeholder="No goal" onChange={e=>setDraft({...draft,[key]:Math.max(0,Number(e.target.value))})} disabled={busy}/></label>)}</div>
      <small>Leave a target blank if you don't want a goal for that period.</small>
      <label className="ss-check ss-goal-share"><input type="checkbox" checked={draft.shared} disabled={busy} onChange={e=>setDraft({...draft,shared:e.target.checked})}/>{draft.shared?<Eye size={18}/>:<LockKeyhole size={18}/>} Share my reading goals</label>
      <small>People who can open your shared profile will see only your goals, progress and most-read authors. Your individual reading dates and full reading list remain private. A private profile stays private.</small>
      <div className="ss-goal-actions"><button type="button" className="ss-btn" disabled={busy} onClick={()=>setDraft(null)}>Cancel</button><button type="submit" className="ss-btn ss-primary" disabled={busy}>{busy?"Saving…":"Save goals"}</button></div>
    </form>}

    {summary&&<GoalOverview summary={summary} authorsReady={books.length>0||!data?.completions.length}/>}
    {summary&&<p className="ss-goal-note">New authors count when you finish your first known book by them. Books count when marked Read.</p>}
    {summary&&summary.undatedBooks>0&&<p className="ss-goal-note">{summary.undatedBooks} {summary.undatedBooks===1?"book needs":"books need"} a finish date to count toward time-based goals.</p>}
    {finished.length>0&&!dateEditor&&<button type="button" className="ss-btn" onClick={()=>{setDateEditor(true);choose(finished[0].bookId);setNotice("");}}><CalendarDays size={16}/> Add or edit finish dates</button>}
    {dateEditor&&<form className="ss-edit ss-goal-editor" onSubmit={e=>void saveDate(e)}>
      <label>Book marked Read<select value={selected} onChange={e=>choose(e.target.value)} disabled={busy}>
        {finished.map(b=><option key={b.bookId} value={b.bookId}>{byId.get(b.bookId)?.title||"Unavailable book"}{b.completedOn?" · "+b.completedOn:" · no date"}</option>)}</select></label>
      <label>Date finished<input type="date" min="1900-01-01" max={localDay()} value={date} onChange={e=>setDate(e.target.value)} required disabled={busy}/></label>
      <div className="ss-goal-actions"><button type="button" className="ss-btn" disabled={busy} onClick={()=>setDateEditor(false)}>Cancel</button><button type="button" className="ss-btn" disabled={busy} onClick={e=>void saveDate(e,true)}>Clear date</button><button type="submit" className="ss-btn ss-primary" disabled={busy||!date}>{busy?"Saving…":"Save date"}</button></div>
    </form>}
    </GoalAccordion>
    {summary&&<Shelflings key={session.user.id} session={session} revision={JSON.stringify([summary.goals,summary.monthlyBooks,summary.yearlyBooks,summary.monthlyAuthors,summary.yearlyAuthors])}/>}
  </section>;
}

export function SharedReadingGoals({address}:{address:{handle?:string;token?:string}}) {
  const [summary,setSummary]=useState<Omit<GoalSummary,"undatedBooks">|null>(null);
  useEffect(()=>{
    let active=true;setSummary(null);
    readerApi<Omit<GoalSummary,"undatedBooks">|null>(api,null,"POST",address).then(v=>{if(active)setSummary(v);}).catch(()=>{});
    return ()=>{active=false;};
  },[address.handle,address.token]);
  return summary?<section className="ss-box ss-goals" aria-label="Shared reading goals"><GoalAccordion label="Shared reading goals" heading={<h2>Reading goals</h2>} summary={<ReadingProgressSummary summary={summary}/>}><GoalOverview summary={summary}/></GoalAccordion></section>:null;
}
