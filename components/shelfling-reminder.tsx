"use client";
import {useEffect,useState,useRef} from "react";
import {Bell,ChevronDown} from "lucide-react";
import type {ReaderSession} from "@/lib/reader-auth";
import {localDay} from "@/lib/reading-goals";
import {SHELFLING_CARE_CHANGED} from "@/lib/shelflings";
import {draftRpc,enableDevicePush,pushRegistered,devicePushSupported,type DraftSettings} from "@/lib/draft-notifications";
import {shelfRpc} from "./shelflings";
import "./shelflings.css";

type Status={owned:boolean;due:boolean;enabled:boolean;timezone:string|null;time:string};
export function ShelflingReminder({session}:{session:ReaderSession}){
 const [status,setStatus]=useState<Status|null>(null),[expanded,setExpanded]=useState(false),[time,setTime]=useState("19:00"),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[registered,setRegistered]=useState(false),[device,setDevice]=useState<DraftSettings|null>(null),[supported,setSupported]=useState(false);
 const edited=useRef(false);
 const request=useRef(0);
 const readStatus=async()=>{const seq=++request.current;const result=await shelfRpc<Status>(session,"blk_shelfling_reminder_status",{p_day:localDay()});if(seq!==request.current)return;setStatus(result);if(!edited.current)setTime(result.time);};
 async function loadDevice(){setSupported(devicePushSupported());const [settings,isRegistered]=await Promise.all([draftRpc<DraftSettings>(session,"notification_settings"),pushRegistered(session).catch(()=>false)]);setDevice(settings);setRegistered(isRegistered);}
 useEffect(()=>{let active=true;const refresh=()=>{void readStatus().catch(()=>{if(active)setStatus(null);});};refresh();const timer=window.setInterval(refresh,60000);window.addEventListener("focus",refresh);window.addEventListener(SHELFLING_CARE_CHANGED,refresh);document.addEventListener("visibilitychange",refresh);return()=>{active=false;request.current++;clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener(SHELFLING_CARE_CHANGED,refresh);document.removeEventListener("visibilitychange",refresh);};},[session.access_token,session.user.id]);
 useEffect(()=>{if(expanded)void loadDevice().catch(e=>setMessage(e.message));},[expanded,session.access_token]);
 async function save(enabled:boolean,register=false){
  if(!status?.owned||busy)return;setBusy(true);setMessage("");
  try{
   if(register&&!registered){if(!device?.vapid_public)throw new Error("Device delivery is still preparing.");await enableDevicePush(session,device.vapid_public);setRegistered(true);}
   const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";
   const result=await shelfRpc<Status>(session,"blk_shelfling_set_reminder",{p_enabled:enabled,p_timezone:tz,p_time:time,p_day:localDay()});
   setStatus(result);edited.current=false;setMessage(enabled?"Daily device reminder saved.":"Device feeding reminders turned off.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not save reminder.");}finally{setBusy(false);}
 }
 if(!status?.owned)return null;
 return <section className="sl-reminder" aria-label="Shelfling feeding reminders">
  {status.due&&<div className="sl-reminder-banner" role="status"><Bell size={20} aria-hidden="true"/><div><strong>Time to care for your Shelfling!</strong><p>Complete today’s reading check-in or writing goal to feed your companion.</p></div></div>}
  <button type="button" className="sl-reminder-toggle" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><span><Bell size={17}/> Feeding reminders</span><span>{status.enabled?"On":"Off"} <ChevronDown size={17} style={{transform:expanded?"rotate(180deg)":undefined}}/></span></button>
  {expanded&&<div className="sl-reminder-options"><p>Get one device reminder per day if a Shelfling still needs care. Rest days and completed goals are skipped.</p>
  <label>Reminder time<input type="time" value={time} disabled={busy} onChange={e=>{edited.current=true;setTime(e.target.value);}}/></label>
  <small>Uses your current device time zone. Device delivery uses the same permission as Draft Shelf alerts; turn feeding reminders off independently.</small>
  {!supported&&<small>For iPhone, open the Home Screen app to enable device alerts. In-app reminders are still available.</small>}
  {supported&&device&&!device.vapid_public&&<small>Device delivery is preparing. Try again shortly.</small>}
  {status.enabled&&<button type="button" className="sl-button" disabled={busy} onClick={()=>save(false)}>Turn off feeding reminders</button>}
  {supported&&<button type="button" className="sl-button sl-primary" disabled={busy||!device?.vapid_public||!time} onClick={()=>save(true,true)}>{registered?(status.enabled?"Save reminder time":"Turn on daily reminder"):"Enable on this device"}</button>}
  {message&&<p role="status">{message}</p>}</div>}
 </section>;
}
