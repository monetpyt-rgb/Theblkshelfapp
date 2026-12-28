"use client";
import { useEffect,useState,useRef,useCallback,type CSSProperties,type FormEvent } from "react";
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
type PetAction = "pet" | "play" | "feed" | "evolve";
type PetReward = {id:number;action:PetAction};
const petKey=(p:Shelfling)=>optionKey(p.goal_kind,p.goal_period)+"|"+p.created_at;
const interactionCss = `
.sl-live-portrait{position:relative;overflow:hidden;border-radius:.6rem;background:#f9eddb;aspect-ratio:1;isolation:isolate}
.sl-live-portrait .sl-sprite-base{position:absolute;inset:0;transform-origin:center 85%}
.sl-live-portrait .sl-sprite-base.sl-awake-mini{transform:scale(.73)}
.sl-sprite-motion{width:100%;height:100%;transform-origin:50% 85%;animation:sl-life-breathe 4s ease-in-out infinite}
.sl-live-portrait[data-awake=false] .sl-sprite-motion{animation:sl-life-rest 5.5s ease-in-out infinite}
.sl-live-portrait[data-kind=garage] .sl-sprite-motion{animation:none}
.sl-live-portrait[data-kind=plant] .sl-sprite-motion{animation:sl-life-sway 5s ease-in-out infinite}
.sl-live-portrait .sl-sprite-motion[data-action=pet]{animation:sl-life-pet .7s ease-in-out both}
.sl-live-portrait .sl-sprite-motion[data-action=play]{animation:sl-life-play 1s ease-in-out both}
.sl-live-portrait[data-kind=winged] .sl-sprite-motion[data-action=play]{animation:sl-life-fly 1.1s ease-in-out both}
.sl-live-portrait[data-kind=garage] .sl-sprite-motion[data-action=play]{animation:sl-life-roll 1.05s ease-in-out both}
.sl-live-portrait[data-kind=plant] .sl-sprite-motion[data-action=play]{animation:sl-life-pet .9s ease-in-out both}
.sl-live-portrait .sl-sprite-motion[data-action=feed]{animation:sl-life-feed 1s ease-in-out both}
.sl-live-portrait .sl-sprite-motion[data-action=evolve]{animation:sl-life-evolve 1.35s ease-in-out both}
.sl-pet-touch{position:absolute;inset:0;z-index:3;border:0;background:transparent;border-radius:.6rem;cursor:pointer;touch-action:pan-y;-webkit-tap-highlight-color:transparent}
.sl-pet-touch:focus-visible{outline:3px solid #80602e;outline-offset:-4px}
.sl-pet-reaction{position:absolute;z-index:2;inset:0;display:flex;align-items:flex-start;justify-content:center;padding-top:12%;pointer-events:none;font-size:clamp(1.2rem,5vw,2rem);color:#a15b50;text-shadow:0 1px 3px #fff3dd;animation:sl-life-hearts 1.4s ease-out both}
.sl-pet-reaction[data-action=evolve]{inset:5%;align-items:center;padding:0;color:#d8a13d;border-radius:50%;box-shadow:inset 0 0 25px #fff1b5,0 0 25px #f2cd74}
.sl-pet-play{min-height:44px;max-width:100%;overflow-wrap:anywhere}
.sl-pet-feedback{min-height:2.1em;line-height:1.35;font-size:.75rem;color:inherit;opacity:.9}
@keyframes sl-life-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.018,1.035)}}
@keyframes sl-life-rest{0%,100%{transform:scale(1)}50%{transform:scale(1.012,1.02)}}
@keyframes sl-life-sway{0%,100%{transform:rotate(-1deg) scale(1.025)}50%{transform:rotate(1deg) scale(1.025)}}
@keyframes sl-life-pet{0%,100%{transform:scale(1)}30%{transform:rotate(-3deg) scale(1.04)}70%{transform:rotate(3deg) scale(1.025)}}
@keyframes sl-life-play{0%,100%{transform:translateY(0)}25%{transform:translateY(-6%) rotate(-3deg)}48%{transform:translateY(1%) scale(1.03,.97)}72%{transform:translateY(-4%) rotate(3deg)}}
@keyframes sl-life-fly{0%,100%{transform:translateY(0)}35%{transform:translateY(-8%) scale(1.035)}70%{transform:translateY(-3%) rotate(3deg)}}
@keyframes sl-life-roll{0%,100%{transform:translateX(0)}35%{transform:translateX(-5%) rotate(-2deg)}70%{transform:translateX(5%) rotate(2deg)}}
@keyframes sl-life-feed{0%,100%{transform:scale(1)}25%,65%{transform:scale(1.035,.98) translateY(2%)}45%,85%{transform:translateY(-3%)}}
@keyframes sl-life-evolve{0%{transform:scale(.9);filter:brightness(1.4)}45%{transform:scale(1.09);filter:brightness(1.16)}100%{transform:scale(1);filter:brightness(1)}}
@keyframes sl-life-hearts{0%{opacity:0;transform:translateY(15%) scale(.7)}30%{opacity:1;transform:translateY(0) scale(1.1)}75%{opacity:1}100%{opacity:0;transform:translateY(-10%) scale(1.05)}}
@media(prefers-reduced-motion:reduce){.sl-live-portrait .sl-sprite-motion,.sl-pet-reaction{animation:none!important}.sl-pet-reaction{opacity:1;transform:none}}
`;
function InteractivePortrait({pet,appearance,state,reward}:{pet:Shelfling;appearance:ReturnType<typeof petAppearance>;state:string;reward?:PetReward}){
 const {awake,garage,modelStage,mini}=appearance;
 const kind=garage?"garage":pet.species==="plant"?"plant":["dragon","griffin","phoenix"].includes(pet.species)?"winged":"animal";
 const [reaction,setReaction]=useState<{action:PetAction;id:number}|null>(null);
 const [feedback,setFeedback]=useState("");
 const serial=useRef(0), timer=useRef<ReturnType<typeof setTimeout>|null>(null), lastReward=useRef(0);
 const stroke=useRef<{x:number;y:number;done:boolean}|null>(null), suppressClick=useRef(false);
 const react=useCallback((action:PetAction)=>{
  if(timer.current)clearTimeout(timer.current);
  const name=pet.name;
  const message=action==="evolve"?name+" reached a new evolution milestone!":action==="feed"?name+" enjoyed daily care!":action==="pet"?(garage?name+" gives you a little shine!":kind==="plant"?name+" loves the attention!":name+" sends you some love!"):(garage?name+" is ready to roll!":kind==="plant"?name+" sways happily!":name+" plays with you!");
  setReaction({action,id:++serial.current});setFeedback(message);
  timer.current=setTimeout(()=>{setReaction(null);setFeedback("");},1600);
 },[pet.name,garage,kind]);
 useEffect(()=>{if(reward&&reward.id!==lastReward.current){lastReward.current=reward.id;react(reward.action);}},[reward,react]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 const symbol=reaction?.action==="feed"?<FoodIcon species={pet.species}/>:reaction?.action==="evolve"?"✦ ✧ ✦":garage?"✦ ✨":kind==="plant"?"✨ 🌿":"♡ ♥ ♡";
 return <>
  <div className="sl-live-portrait" data-kind={kind} data-awake={awake}>
   <div className={"sl-sprite-base"+(mini?" sl-awake-mini":"")}><div key={reaction?.id||0} className="sl-sprite-motion" data-action={reaction?.action||"idle"}><Model species={pet.species} stage={modelStage} label={state}/></div></div>
   {pet.fed_today?<div className="sl-food-float"><FoodIcon species={pet.species}/><span aria-hidden="true">♥</span></div>:!awake?<span className="sl-sleep-tag">{garage?"Parked":kind==="plant"?"Dormant":"Zzz"}</span>:null}
   {reaction&&<div key={reaction.id} className="sl-pet-reaction" data-action={reaction.action} aria-hidden="true">{symbol}</div>}
   <button type="button" className="sl-pet-touch" aria-label={(garage?"Polish ":kind==="plant"?"Give love to ":"Pet ")+pet.name}
    onPointerDown={e=>{stroke.current={x:e.clientX,y:e.clientY,done:false};suppressClick.current=false;}}
    onPointerMove={e=>{const s=stroke.current;if(!s||s.done||Math.abs(e.clientY-s.y)>30)return;if(Math.abs(e.clientX-s.x)>18){s.done=true;suppressClick.current=true;react("pet");}}}
    onPointerUp={()=>{stroke.current=null;}} onPointerCancel={()=>{stroke.current=null;suppressClick.current=false;}} onPointerLeave={()=>{stroke.current=null;}}
    onClick={e=>{if(e.detail!==0&&suppressClick.current){suppressClick.current=false;return;}react("pet");}}/>
  </div>
  <button type="button" className="sl-button sl-pet-play" onClick={()=>react("play")}>{garage?"Go for a ride":kind==="plant"?"Say hello":"Play with me"}</button>
  <small className="sl-pet-feedback" role="status">{feedback||(garage?"Tap or swipe to polish":kind==="plant"?"Tap or swipe to give love":"Tap or swipe to pet")}</small>
 </>;
}
function PetCard({pet,active,busy,onRelease,reward}:{pet:Shelfling;active:boolean;busy:boolean;onRelease:(pet:Shelfling)=>Promise<void>;reward?:PetReward}){
 const appearance=petAppearance(pet),{stage,awake,garage}=appearance,food=foodFor(pet.species);
 const state=!awake?(garage?"Parked":pet.species==="plant"?"Dormant":"Sleeping"):stage===0?(garage?"Ready to roll":pet.species==="plant"?"Awake sprout":"Awake baby"):stages[stage];
 const meal=pet.fed_today?food.action+" today!":awake?"Care available when you’re ready":garage?"Parked comfortably":pet.species==="plant"?"Resting comfortably":"Resting comfortably";
 return <article className="sl-pet">
  <InteractivePortrait pet={pet} appearance={appearance} state={state} reward={reward}/>
  <div className="sl-pet-content"><h4>{pet.name}</h4><span>{modelFor(pet.species)?.name} · {state}</span><small>{pet.goal_label}{pet.goal_kind.startsWith("draft")?"":" · "+pet.goal_period}</small>
  <div className={"sl-care-badge"+(pet.fed_today?" sl-care-done":"")}><FoodIcon species={pet.species}/><div><strong>{meal}</strong><small>{food.label}</small></div></div>
  {pet.feed_count!==undefined&&pet.feed_count>0&&<small>{pet.feed_count} {pet.feed_count===1?"day":"days"} cared for</small>}
  <progress aria-label={pet.name+" evolution"} value={pet.progress} max={100}/><span>{pet.progress}% evolved{pet.completed_at?" · Goal complete!":!active?" · Saved in collection":""}</span>
  {pet.legacy_goal&&<small>Previous goal companion · daily care still available</small>}
  <ReleaseButton pet={pet} disabled={busy} onRelease={onRelease}/>
  </div></article>;
}
export function Shelflings({session,authorId="",revision=0,direct=false,initialAdoption=false,preferredPet,onGoals}:{session:ReaderSession;authorId?:string;revision?:number|string;mode?:"writing";direct?:boolean;initialAdoption?:boolean;preferredPet?:string;onGoals?:()=>void}){
 const [day,setDay]=useState(localDay);
 const [data,setData]=useState<ShelflingDashboard|null>(null),[err,setErr]=useState(""),[retry,setRetry]=useState(0),[open,setOpen]=useState(initialAdoption),[goal,setGoal]=useState(""),[theme,setTheme]=useState<string>("jungle"),[species,setSpecies]=useState(""),[name,setName]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 useEffect(()=>{const refreshDay=()=>setDay(localDay());const timer=window.setInterval(refreshDay,60000);window.addEventListener("focus",refreshDay);document.addEventListener("visibilitychange",refreshDay);return()=>{clearInterval(timer);window.removeEventListener("focus",refreshDay);document.removeEventListener("visibilitychange",refreshDay);};},[]);
 useEffect(()=>{let active=true;setErr("");shelfRpc<ShelflingDashboard>(session,"blk_shelfling_dashboard",{p_author:authorId,p_day:day}).then(d=>{if(active)setData(d);}).catch(e=>{if(active)setErr(e.message);});return()=>{active=false;};},[session.access_token,authorId,revision,retry,day]);
 useEffect(()=>{const refresh=()=>setRetry(v=>v+1);window.addEventListener(SHELFLING_CARE_CHANGED,refresh);return()=>window.removeEventListener(SHELFLING_CARE_CHANGED,refresh);},[]);
 const previousPets=useRef<Map<string,Shelfling>>(new Map()),rewardId=useRef(0);
 const [rewards,setRewards]=useState<Record<string,PetReward>>({});
 useEffect(()=>{if(!data)return;const next:Record<string,PetReward>={};for(const p of data.pets){const key=petKey(p),before=previousPets.current.get(key);if(before){const action=stageFor(p.progress)>stageFor(before.progress)?"evolve":!before.fed_today&&p.fed_today?"feed":null;if(action)next[key]={id:++rewardId.current,action};}}previousPets.current=new Map(data.pets.map(p=>[petKey(p),p]));setRewards(next);},[data]);
 const activeKeys=new Set((data?.options||[]).map(o=>optionKey(o.kind,o.period))), already=new Set((data?.pets||[]).map(p=>optionKey(p.goal_kind,p.goal_period)));
 const available=(data?.options||[]).filter(o=>!already.has(optionKey(o.kind,o.period)));
 const chosen=available.find(o=>optionKey(o.kind,o.period)===goal)||available[0];
 const pickedCollection=collections.find(c=>c.id===theme)||collections[0];
 const prioritize=(pets:Shelfling[])=>[...pets].sort((a,b)=>Number(petKey(b)===preferredPet)-Number(petKey(a)===preferredPet));
 const current=prioritize(data?.pets.filter(p=>activeKeys.has(optionKey(p.goal_kind,p.goal_period))&&!p.completed_at)||[]);
 const collection=prioritize(data?.pets.filter(p=>p.completed_at||!activeKeys.has(optionKey(p.goal_kind,p.goal_period)))||[]);
 const focusedPet=preferredPet?data?.pets.find(p=>petKey(p)===preferredPet):undefined;
 const otherCurrent=current.filter(p=>p!==focusedPet),otherCollection=collection.filter(p=>p!==focusedPet);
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
 <style>{interactionCss}</style>
 {!authorId&&<div className="sl-daily-care"><div><h4>Daily reading check-in</h4><p>{care?.complete?"Today's reading is done! Daily care is recorded.":"Read today? Check in to wake and feed your companions. No pressure if you skip a day."}</p></div><button type="button" className="sl-button sl-primary" disabled={!care||care.complete||busy} onClick={checkIn}>{care?.complete?"✓ Read today":busy?"Saving…":"I read today"}</button>{err&&<p role="alert">{err} <button className="sl-button" type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}</div>}
 <GoalAccordion label={authorId?"Author Shelflings":"Reader Shelflings"} heading={<h3>{data&&!data.pets.length?"Meet your Shelfling":"My Shelflings"}</h3>} showLabel="View" hideLabel="Hide" initialExpanded={direct}
 summary={data?<><span>{data.pets.length?current.length+" growing · "+collection.length+" in collection":available.length?"No Shelflings yet · "+available.length+" "+(available.length===1?"goal":"goals")+" ready":"No Shelflings yet"}</span>{alreadyCared&&<span>Daily care earned today</span>}</>:err?"Shelflings unavailable. View to retry.":"Loading Shelflings…"}>
 <header className="sl-header"><p>{authorId?"Choose a companion for a draft or annual goal. Complete your daily word target to care for them.":"Choose a companion for a monthly or annual book goal. Check in daily to care for them."}</p>{data&&<button className="sl-button sl-primary" type="button" onClick={()=>{setOpen(!open);setGoal(available[0]?optionKey(available[0].kind,available[0].period):"");setNotice("");}}>{open?"Close adoption center":"Shelfling Adoption Center"}</button>}</header>
 {authorId&&care&&<div className="sl-daily-care"><div><h4>Daily writing care</h4><p>{care.complete?"Daily word goal reached! Daily care is recorded.":care.rest_day?"Rest day — relax. Your companion is safe and reminders are paused.":alreadyCared?"Daily care already earned today.":care.target>0?Math.min(care.value,care.target).toLocaleString()+" / "+care.target.toLocaleString()+" words toward today's meal.":"Set a daily word goal in Writing goals to feed your companions."}</p></div></div>}
 {err&&<p role="alert">{err} <button className="sl-button" type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
 {notice&&<p role="status">{notice}</p>}
 {!data&&!err&&<p role="status">Loading Shelflings…</p>}
 {data&&!available.length&&<div className="sl-adopt-note"><p>{data.pets.length?"All eligible goals already have companions, or are complete.":"Set a "+(authorId?"draft, annual word, manuscript or publishing":"monthly or annual book")+" goal to adopt your first Shelfling."} You can browse every collection before adopting.</p>{onGoals&&<button type="button" className="sl-button" onClick={onGoals}>{authorId?"Open Annual goals":"Go to My Shelf for goals"}</button>}</div>}
 {open&&data&&<form className="sl-adoption" onSubmit={adopt}><h4>Shelfling Adoption Center</h4>{available.length>0&&<label>Grow with this goal<select value={chosen?optionKey(chosen.kind,chosen.period):""} required onChange={e=>setGoal(e.target.value)}><option value="" disabled>Choose a goal</option>{available.map(o=><option key={optionKey(o.kind,o.period)} value={optionKey(o.kind,o.period)}>{o.label} ({o.current_value.toLocaleString()} / {o.target.toLocaleString()})</option>)}</select></label>}<div className="sl-theme-tabs" aria-label="Collections">{collections.map(c=><button key={c.id} type="button" className="sl-button" aria-pressed={theme===c.id} onClick={()=>{setTheme(c.id);setSpecies("");}}>{c.name}</button>)}</div><div className="sl-pick-grid">{pickedCollection.models.map(([id,label])=><button key={id} type="button" className="sl-choice" aria-pressed={species===id} onClick={()=>setSpecies(id)}><Model species={id} stage={0}/><span>{label}</span></button>)}</div>{available.length>0&&<><label>Name your Shelfling<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="A little name for your companion"/></label><button className="sl-button sl-primary" type="submit" disabled={busy||!chosen||!species||!name.trim()}>{busy?"Adopting…":"Adopt Shelfling"}</button></>}{!available.length&&<small>Choose an eligible goal before adopting. Browsing does not create a companion.</small>}</form>}
 {focusedPet&&<div className="sl-pet-grid sl-focused-pet"><PetCard key={petKey(focusedPet)} pet={focusedPet} reward={rewards[petKey(focusedPet)]} active={current.includes(focusedPet)} busy={busy} onRelease={releasePet}/></div>}
 {otherCurrent.length>0&&<div className="sl-pet-grid">{otherCurrent.map(p=><PetCard key={optionKey(p.goal_kind,p.goal_period)+"|"+p.created_at} pet={p} reward={rewards[petKey(p)]} active busy={busy} onRelease={releasePet}/>)}</div>}
 {otherCollection.length>0&&<details className="sl-collection" open={!current.length&&!focusedPet}><summary>My collection ({otherCollection.length})</summary><div className="sl-pet-grid">{otherCollection.map(p=><PetCard key={optionKey(p.goal_kind,p.goal_period)+"|"+p.created_at} pet={p} reward={rewards[petKey(p)]} active={false} busy={busy} onRelease={releasePet}/>)}</div></details>}
 <small>Daily care is an optional reward. Petting and playing are always available, even on rest days. Evolution is earned only through your {authorId?"draft and annual":"book"} goals at 25%, 50%, 75% and 100%. Missing a day never takes away progress, evolution or your companion. Your Shelflings and care history stay private.</small></GoalAccordion></section>;
}
