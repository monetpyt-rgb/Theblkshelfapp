// Dedicated owner-only worker. Keep the gateway JWT check enabled, and validate
// a dedicated Vault credential server-side before claiming any notices.
// No client data, recipient, subject or email content is accepted from the request.
const URL_BASE=Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_KEY=Deno.env.get("RESEND_API_KEY");
const FROM=Deno.env.get("AUTHOR_LINK_FROM");
const OWNER="info@theblkshelf.com";
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
type Notice={user_id:string;lease_token:string;payload:{email:string;username:string|null;registered_at:string;verified_at:string;verified_total:number}};
const date=(value:string)=>new Date(value).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"})+" ET";
async function rpc<T>(name:string,body:Record<string,unknown>):Promise<T>{
 const res=await fetch(URL_BASE+"/rest/v1/rpc/blk_signup_notice_"+name,{method:"POST",headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw new Error("database_request_failed");
 return await res.json() as T;
}
async function send(subject:string,text:string,idempotency:string){
 const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+RESEND_KEY,"Content-Type":"application/json","Idempotency-Key":idempotency},body:JSON.stringify({from:FROM,to:[OWNER],subject,text}),signal:AbortSignal.timeout(9000)});
 if(!res.ok)throw new Error("mail_provider_"+res.status);
}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const secret=req.headers.get("X-BLK-Signup-Secret")||"";
 if(!/^[a-f0-9]{64}$/.test(secret))return reply({error:"Unauthorized"},401);
 if(!SERVICE_KEY||!URL_BASE||!RESEND_KEY||!FROM)return reply({error:"Email service unavailable"},503);
 try{
  if(!await rpc<boolean>("authorized",{p_secret:secret}))return reply({error:"Unauthorized"},401);
  // Explicit, authenticated deployment check; sends no actual reader data.
  if(req.headers.get("X-BLK-Signup-Test")==="1"){
   await send("TEST — New Reader Registration | The BLK Shelf","This is a test of your owner-only signup notifications. No reader registered for this test. Future notices will include a verified registrant’s email, username if set, registration time and verified account count.","blk-signup-notices-test-v1");
   return reply({test:"accepted"});
  }
  const notices=await rpc<Notice[]>("claim",{p_secret:secret});
  let accepted=0,failed=0;
  for(const n of notices){
   const p=n.payload;
   try{
    await send("New Reader Registration | The BLK Shelf",[
      "A new BLK Shelf account has been verified!",
      "Email: "+p.email,
      "Username: "+(p.username||"Not set yet"),
      "Registered: "+date(p.registered_at),
      "Verified: "+date(p.verified_at),
      "Total verified accounts: "+p.verified_total,
      "",
      "The BLK Shelf · Private owner notification"
    ].join("\n"),"blk-signup/"+n.user_id);
    if(await rpc<boolean>("finish",{p_user:n.user_id,p_lease:n.lease_token,p_success:true,p_error:null}))accepted++;
   }catch(e){
    failed++;
    const reason=e instanceof Error&&/^mail_provider_\d{3}$/.test(e.message)?e.message:"delivery_or_receipt_failed";
    try{await rpc("finish",{p_user:n.user_id,p_lease:n.lease_token,p_success:false,p_error:reason});}catch{/* lease expires and retries */}
   }
   // Keep within the existing sender's API limits during bursts.
   if(n!==notices[notices.length-1])await new Promise(resolve=>setTimeout(resolve,650));
  }
  return reply({claimed:notices.length,accepted,failed});
 }catch{return reply({error:"Signup notification worker unavailable"},503);}
});
