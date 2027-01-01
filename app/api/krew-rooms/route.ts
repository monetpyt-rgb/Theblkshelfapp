import { authenticatedReader, readerJson as json } from "@/lib/reader-server";
import { readerRpc } from "@/lib/reader-storage";
import { handlePattern } from "@/lib/shelfspace";
export const dynamic = "force-dynamic";
const actions = ["list","create","detail","invite","accept","leave","progress","post","poll","vote"];
export async function POST(request: Request) {
  try {
    if (!await authenticatedReader(request)) return json({error:"Log in to use your Krew."},401);
    if (Number(request.headers.get("content-length"))>120000) return json({error:"Choose a smaller room cover."},413);
    const body = await request.json().catch(()=>null);
    if (!body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length>120000) return json({error:"Invalid request."},400);
    const {action,...args}=body;
    let result:unknown;
    if (action==="mood-get" || action==="mood-set") {
      if (args.handle!=null && (typeof args.handle!=="string"||!handlePattern.test(args.handle))) return json({error:"Invalid profile."},400);
      if (action==="mood-set" && (typeof args.text!=="string"||args.text.length>64||/[\u0000-\u001f\u007f]/.test(args.text))) return json({error:"Choose a status up to 64 characters."},400);
      result=await readerRpc(request,"blk_krew_mood",{p_handle:action==="mood-get"?args.handle??null:null,p_action:action==="mood-get"?"get":"set",p_mood:action==="mood-set"?args.text:null,p_day:args.day===true});
    } else {
      if (!actions.includes(action)) return json({error:"Invalid room action."},400);
      result=await readerRpc(request,"blk_krew_rooms_action",{p_action:action,p_args:args});
    }
    if (result && typeof result==="object" && "error" in result) return json(result,400);
    return json(result);
  } catch { return json({error:"Krew Rooms are temporarily unavailable. Please try again."},503); }
}
