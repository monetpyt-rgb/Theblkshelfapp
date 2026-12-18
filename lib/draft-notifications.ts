import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config";
import type { ReaderSession } from "./reader-auth";

export type DraftSettings = { email_enabled:boolean; push_count:number; vapid_public:string|null; email_verified:boolean };

export async function draftRpc<T>(session:ReaderSession, name:string, body:Record<string,unknown>={}):Promise<T>{
 const r=await fetch(SUPABASE_URL+"/rest/v1/rpc/blk_draft_"+name,{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const v=await r.json().catch(()=>null);
 if(!r.ok)throw new Error(v?.message||"Could not save notification settings. Try again.");
 return v as T;
}
export function devicePushSupported(){
 return typeof window!=="undefined"&&window.isSecureContext&&"Notification" in window&&"serviceWorker" in navigator&&"PushManager" in window;
}
function decodeKey(s:string){
 const value=(s+"=".repeat((4-s.length%4)%4)).replace(/-/g,"+").replace(/_/g,"/");
 return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
}
async function existingPush(){
 if(!devicePushSupported())return null;
 const reg=await navigator.serviceWorker.getRegistration("/");
 return reg?.pushManager.getSubscription()||null;
}
export async function pushRegistered(session:ReaderSession){
 const s=await existingPush();
 return s?draftRpc<boolean>(session,"push_registered",{p_endpoint:s.endpoint}):false;
}
export async function enableDevicePush(session:ReaderSession,key:string){
 if(!devicePushSupported())throw new Error("Device notifications require a supported browser or installed Home Screen app.");
 // Must call permission immediately in the user's click gesture (especially iOS).
 const permission=await Notification.requestPermission();
 if(permission!=="granted")throw new Error("Notifications are off. You can allow them in your device or browser settings.");
 await navigator.serviceWorker.register("/draft-notifications-sw.js",{scope:"/"});
 const reg=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error("Device delivery is still preparing. Try again.")),12000))]);
 let sub=await reg.pushManager.getSubscription();
 if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(key)});
 const json=sub.toJSON();
 if(!json.keys?.p256dh||!json.keys.auth)throw new Error("Device subscription could not be created.");
 try { await draftRpc<string>(session,"register_push",{p_endpoint:sub.endpoint,p_p256dh:json.keys.p256dh,p_auth:json.keys.auth}); }
 catch(error){await sub.unsubscribe().catch(()=>false);throw error;}
}
export async function disableDevicePush(session:ReaderSession){
 const sub=await existingPush();
 if(sub){await draftRpc(session,"remove_push",{p_endpoint:sub.endpoint});await sub.unsubscribe();}
}
export async function disableAllDevicePush(session:ReaderSession){
 await draftRpc(session,"remove_push",{p_endpoint:null});
 const sub=await existingPush();
 if(sub)await sub.unsubscribe();
}
export async function disconnectDraftDevice(session:ReaderSession|null){
 if(!session)return;
 // Never leave a signed-out device subscribed if local deletion can succeed.
 const sub=await existingPush().catch(()=>null);
 if(sub){await draftRpc(session,"remove_push",{p_endpoint:sub.endpoint}).catch(()=>{});await sub.unsubscribe().catch(()=>false);}
}
