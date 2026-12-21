// Scheduled server-only delivery. No user-supplied recipient, subject or URL.
import webpush from "npm:web-push@3.6.7";
const base=Deno.env.get("SUPABASE_URL")!;
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const resend=Deno.env.get("RESEND_API_KEY");
const from=Deno.env.get("AUTHOR_LINK_FROM");
const app="https://theblkshelfapp.vercel.app/?draftNotifications=1";
const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function rpc(name:string,body:Record<string,unknown>={},scope="draft"){
 const r=await fetch(base+"/rest/v1/rpc/blk_"+scope+"_worker_"+name,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error("Database request failed");
 return await r.json().catch(()=>null);
}
type Job={id:string;channel:"email"|"push";kind:string;author:string;title:string;milestone?:number;release_date?:string;email?:string;endpoint?:string;p256dh?:string;auth?:string};
export function eventMessage(j:Job){
 switch(j.kind){
  case "milestone":return "Reached "+j.milestone+"% progress!";
  case "reveal":return "A secret project has been revealed!";
  case "cover":return "The cover has been revealed!";
  case "release":return "A release date has been announced"+(j.release_date?": "+j.release_date:"")+".";
  case "publication":return "The book is now published!";
  default: return "There is a new update.";
 }
}
export function validEndpoint(endpoint:string){
 try{
  const u=new URL(endpoint);
  return endpoint.length<=2048&&u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&!u.hash&&(
   u.hostname==="fcm.googleapis.com"||u.hostname==="android.googleapis.com"||
   ["push.apple.com","push.services.mozilla.com","notify.windows.com"].some(x=>u.hostname===x||u.hostname.endsWith("."+x))
  );
 }catch{return false;}
}
async function sendEmail(j:Job){
 if(!resend||!from||!j.email)return "retry";
 // Plain-text email prevents markup/URL injection via author-controlled title.
 const text=j.author+" · "+j.title+"\n\n"+eventMessage(j)+"\n\nOpen My Shelf: "+app+"\n\nYou receive these emails because you opted into Draft Shelf email updates. Manage email or device alerts in My Shelf → Draft Shelf notifications.";
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+resend,"Content-Type":"application/json","Idempotency-Key":"draft-"+j.id},body:JSON.stringify({from,to:[j.email],subject:"The BLK Shelf — Draft Shelf update",text}),signal:AbortSignal.timeout(10000)});
 if(r.ok)return "sent";
 if(r.status===429||r.status>=500||r.status===409||r.status===401||r.status===403)return "retry";
 return "failed";
}
async function sendPush(j:Job,keys:{publicKey:string;privateKey:string}){
 if(!j.endpoint||!j.p256dh||!j.auth||!validEndpoint(j.endpoint))return "expired_device";
 // Lock screens can be shared: avoid reader names, author/title or private details.
 const care=j.kind==="shelfling-care";
 const payload=JSON.stringify({title:"The BLK Shelf",body:care?"Time to care for your Shelfling! Tap to open My Shelf.":"A Draft Shelf project you follow has a new update. Tap to view it.",url:care?"/?shelflingReminder=1":"/?draftNotifications=1",tag:(care?"shelfling-":"draft-")+j.id,kind:care?"shelfling-care":"draft-update"});
 try {
  await webpush.sendNotification({endpoint:j.endpoint,keys:{p256dh:j.p256dh,auth:j.auth}},payload,{vapidDetails:{subject:"mailto:info@theblkshelf.com",publicKey:keys.publicKey,privateKey:keys.privateKey},TTL:care?900:3600,urgency:"normal",topic:j.id.replace(/-/g,"").slice(0,32),timeout:10000});
  return "sent";
 } catch(e) {
  const status=(e as {statusCode?:number}).statusCode;
  if(status===404||status===410)return "expired_device";
  if(status===400||status===413)return "failed";
  return "retry";
 }
}
Deno.serve(async req=>{
 if(req.method!=="POST")return response(405,{error:"Method not allowed"});
 // Only database-generated scheduler token can invoke delivery. No CORS.
 const token=req.headers.get("x-blk-worker-token");
 if(!token||token.length!==72)return response(403,{error:"Forbidden"});
 try {
  if(await rpc("authorize",{p_token:token})!==true)return response(403,{error:"Forbidden"});
  let keys=await rpc("vapid",{p_public:null,p_private:null});
  if(!keys?.publicKey){
   const generated=webpush.generateVAPIDKeys();
   keys=await rpc("vapid",{p_public:generated.publicKey,p_private:generated.privateKey});
  }
  const ids:string[]=await rpc("claim")||[];
  // Use the same opt-in push transport; reserve the remaining batch for care.
  // A migration still being installed must never stop existing draft notices.
  let reminderIds:string[]=[];
  if(ids.length<8)try{reminderIds=await rpc("claim",{p_limit:8-ids.length},"shelfling")||[];}catch{}
  const counts={sent:0,skipped:0,retry:0,failed:0,expired_device:0};
  // At most 8 records per run. A stable Resend idempotency key guards against
  // duplicate mail if the provider accepted it before a timeout.
  for(const [id,scope] of [...ids.map(id=>[id,"draft"]),...reminderIds.map(id=>[id,"shelfling"])]){
   let result:keyof typeof counts="retry";
   try{
    const j:Job|null=await rpc("payload",{p_id:id},scope);
    if(!j)result="skipped";
    else if(j.channel==="email")result=await sendEmail(j) as keyof typeof counts;
    else result=await sendPush(j,keys) as keyof typeof counts;
   }catch{result="retry";}
   await rpc("finish",{p_id:id,p_result:result},scope);
   counts[result]++;
  }
  // Only aggregate status counts are logged/returned.
  return response(200,{ok:true,...counts});
 }catch{
  return response(503,{error:"Delivery temporarily unavailable"});
 }
});
