// Supabase Edge Function. Set RESEND_API_KEY and AUTHOR_LINK_FROM as Edge secrets.
// Never send the code or service-role key to the browser or log them.
const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const RESEND_KEY = Deno.env.get("RESEND_API_KEY");
const FROM = Deno.env.get("AUTHOR_LINK_FROM");
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json = (body: unknown, status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const challengePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function createCode() {
  const range = 0x100000000;
  const limit = range - range % 1000000;
  const values = new Uint32Array(1);
  do { crypto.getRandomValues(values); } while(values[0]>=limit);
  return String(values[0]%1000000).padStart(6,"0");
}
async function digest(id:string,code:string){
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(SERVICE_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const result = await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("author-email-link-v1:"+id+":"+code));
  return Array.from(new Uint8Array(result),n=>n.toString(16).padStart(2,"0")).join("");
}
async function rpc(name:string,body:Record<string,unknown>){
  const r=await fetch(URL_BASE+"/rest/v1/rpc/blk_author_email_"+name,{method:"POST",headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw new Error("Verification database unavailable");
  return await r.json().catch(()=>null);
}
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  try{
    const authorization=req.headers.get("authorization");
    if(!authorization?.startsWith("Bearer "))return json({error:"Sign in first."},401);
    const authResponse=await fetch(URL_BASE+"/auth/v1/user",{headers:{apikey:ANON_KEY,Authorization:authorization},signal:AbortSignal.timeout(10000)});
    if(!authResponse.ok)return json({error:"Please sign in again."},401);
    const user=await authResponse.json();
    if(!user.id||!user.email_confirmed_at)return json({error:"Confirm your login email first."},403);
    const raw=await req.text();
    if(raw.length>2048)return json({error:"Invalid request."},400);
    const body=JSON.parse(raw);
    if(body.action==="send"){
      const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
      if(!emailPattern.test(email)||email.length>254)return json({error:"Enter a valid email address."},400);
      if(!RESEND_KEY||!FROM)return json({error:"Author verification email delivery isn't configured yet. Please contact The BLK Shelf team."},503);
      const id=crypto.randomUUID(), code=createCode();
      const state=await rpc("begin",{p_reader:user.id,p_email:email,p_id:id,p_hash:await digest(id,code)});
      if(state==="rate_limited")return json({error:"Please wait at least a minute before requesting another code. Only three requests are allowed per hour."},429);
      if(state==="already_linked")return json({error:"This account already has an Author Shelf."},409);
      if(state!=="not_eligible"&&state!=="send")return json({error:"Unable to request verification."},400);
      if(state==="send"){
        try {
          const mail=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+RESEND_KEY,"Content-Type":"application/json"},body:JSON.stringify({from:FROM,to:[email],subject:"The BLK Shelf — your author verification code",text:"Your Author Shelf verification code is "+code+". Enter it in The BLK Shelf within 10 minutes. If you did not request this code, ignore this email. Never share your code.",html:"<h2>The BLK Shelf</h2><p>Your Author Shelf verification code is:</p><p style='font-size:32px;font-weight:bold;letter-spacing:6px'>"+code+"</p><p>Enter it in The BLK Shelf within 10 minutes. If you did not request this code, ignore this email. Never share your code.</p>"}),signal:AbortSignal.timeout(12000)});
          if(!mail.ok)throw new Error("Delivery failed");
        }catch{
          await rpc("cancel",{p_reader:user.id,p_id:id});
          return json({error:"Email delivery is temporarily unavailable. Please try again later."},503);
        }
      }
      return json({challenge:id,message:"If this email belongs to a uniquely approved author, a code will arrive shortly."});
    }
    if(body.action==="verify"){
      if(typeof body.challenge!=="string"||!challengePattern.test(body.challenge)||typeof body.code!=="string"||!/^\d{6}$/.test(body.code))return json({error:"Enter the six-digit code."},400);
      if(body.confirm!==true)return json({error:"Confirm that you want to connect this author record to your current account."},400);
      const state=await rpc("verify",{p_reader:user.id,p_id:body.challenge,p_hash:await digest(body.challenge,body.code)});
      if(state==="linked")return json({linked:true});
      if(state==="incorrect")return json({error:"That code is incorrect. Check your email and try again."},400);
      if(state==="expired")return json({error:"That code has expired or reached its attempt limit. Request a new code."},400);
      if(state==="review_required")return json({error:"This author shelf has existing private data. Contact The BLK Shelf team to securely move it."},409);
      if(state==="already_linked")return json({error:"Your account is already linked to an author."},409);
      return json({error:"This author record cannot be linked. Contact The BLK Shelf team."},400);
    }
    return json({error:"Invalid request."},400);
  }catch{return json({error:"Verification is temporarily unavailable. Please try again."},503);}
});
