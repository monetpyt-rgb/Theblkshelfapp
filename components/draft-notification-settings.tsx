"use client";
import { useState,useEffect } from "react";
import { Bell,Mail } from "lucide-react";
import type {ReaderSession} from "@/lib/reader-auth";
import {draftRpc,devicePushSupported,pushRegistered,enableDevicePush,disableDevicePush,disableAllDevicePush,type DraftSettings} from "@/lib/draft-notifications";

export function DraftNotificationSettings({session}:{session:ReaderSession}){
 const [settings,setSettings]=useState<DraftSettings|null>(null),[enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[supported,setSupported]=useState(false);
 async function load(){
  setSupported(devicePushSupported());
  const s=await draftRpc<DraftSettings>(session,"notification_settings");
  setSettings(s);
  setEnabled(await pushRegistered(session).catch(()=>false));
 }
 useEffect(()=>{setSettings(null);setMessage("");void load().catch(e=>setMessage(e.message));},[session.user.id,session.access_token]);
 async function changeEmail(){
  if(!settings)return;
  const next=!settings.email_enabled;setBusy(true);setMessage("");
  try{await draftRpc(session,"set_email",{p_enabled:next});await load();setMessage(next?"Email alerts enabled.":"Email alerts turned off.");}
  catch(e){setMessage(e instanceof Error?e.message:"Could not save changes.");}finally{setBusy(false);}
 }
 async function changeDevice(){
  if(!settings)return;
  setBusy(true);setMessage("");
  try{if(enabled){await disableDevicePush(session);setMessage("Device alerts turned off.");}else if(settings.vapid_public){await enableDevicePush(session,settings.vapid_public);setMessage("Device alerts enabled.");}await load();}
  catch(e){setMessage(e instanceof Error?e.message:"Could not change device alerts.");}finally{setBusy(false);}
 }
 async function disableAll(){
  setBusy(true);setMessage("");
  try{await disableAllDevicePush(session);await load();setMessage("All device alerts turned off.");}
  catch(e){setMessage(e instanceof Error?e.message:"Could not turn alerts off.");}finally{setBusy(false);}
 }
 return <div className="as-form" aria-label="Draft Shelf alert preferences">
  <h3>How should we notify you?</h3>
  <p>In-app updates are always available for books you follow. Choose any additional alerts you want for those projects.</p>
  <div className="as-actions"><Mail size={17}/><span>Email alerts</span><button className={settings?.email_enabled?"as-primary":"as-outline"} disabled={busy||!settings||(!settings.email_verified&&!settings.email_enabled)} aria-pressed={!!settings?.email_enabled} onClick={changeEmail}>{settings?.email_enabled?"On · Turn off":"Turn on"}</button></div>
  <small>Sent to your verified BLK Shelf account email. Turn off anytime.</small>
  <div className="as-actions"><Bell size={17}/><span>Device alerts</span><button className={enabled?"as-primary":"as-outline"} disabled={busy||!settings||!supported||(!enabled&&!settings.vapid_public)} aria-pressed={enabled} onClick={changeDevice}>{enabled?"On · Turn off":"Enable on this device"}</button></div>
  {!supported?<small>On iPhone or iPad, add The BLK Shelf to your Home Screen, then open the installed app to enable notifications. Use a compatible browser on other devices.</small>:settings&&!settings.vapid_public?<small>Device delivery is preparing. Try again shortly.</small>:<small>Your device will ask for permission. Alerts appear even when the app is closed if your device supports them.</small>}
  {!!settings?.push_count&&<button className="as-outline" disabled={busy} onClick={disableAll}>Turn off alerts on all devices ({settings.push_count})</button>}
  {message&&<p role="status">{message}</p>}
 </div>;
}
