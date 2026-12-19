import { authenticatedReader, readerJson as json } from "@/lib/reader-server";
import { readerRpc } from "@/lib/reader-storage";
import { handlePattern, tokenPattern } from "@/lib/shelfspace";
export const dynamic="force-dynamic";
const fail=()=>json({error:"Couldn't connect to Krew. Try again."},503);
const denied=()=>json({error:"Log in to manage your Krew."},401);
export async function GET(request:Request){
  try{
    const query=new URL(request.url).searchParams.get("q");
    if(query!==null){
      const q=query.trim().replace(/^@/,"").slice(0,40);
      if(q.length<2)return json([]);
      if(request.headers.has("authorization")&&!await authenticatedReader(request))return denied();
      return json(await readerRpc(request,"blk_space_search",{p_query:q}));
    }
    if(!await authenticatedReader(request))return denied();
    return json(await readerRpc(request,"blk_cousins_list",{}));
  }catch{return fail();}
}
export async function PUT(request:Request){
  try{
    if(!await authenticatedReader(request))return denied();
    const body=await request.json().catch(()=>null);
    if(typeof body?.handle!=="string"||!handlePattern.test(body.handle)||!["add","accept","remove","decline","revoke"].includes(body.action))return json({error:"Choose a valid Krew profile."},400);
    const result=await readerRpc<{error?:string}>(request,"blk_cousins_change",{p_handle:body.handle,p_action:body.action});
    if(result.error)return json({error:result.error==="profile"?"Create your My Shelf username first.":"This Krew profile isn't available for that action."},409);
    return json(result);
  }catch{return fail();}
}

export async function POST(request:Request){
 try{
  if(Number(request.headers.get("content-length"))>512)return json({error:"Invalid profile."},400);
  if(request.headers.has("authorization")&&!await authenticatedReader(request))return denied();
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid profile."},400);
  const handle=body.handle??null,token=body.token??null;
  if((handle!==null&&(typeof handle!=="string"||!handlePattern.test(handle)))||(token!==null&&(typeof token!=="string"||!tokenPattern.test(token)))||(handle!==null&&token!==null))return json({error:"Invalid profile."},400);
  const result=await readerRpc(request,"blk_kin_stats",{p_handle:handle,p_token:token});
  return result?json(result):json({error:"Profile stats aren't available."},404);
 }catch{return fail();}
}
