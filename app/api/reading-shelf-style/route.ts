import { authenticatedReader, readerJson as json } from "@/lib/reader-server";
import { readerRest, ownRows } from "@/lib/reader-storage";
import { cleanShelfStyle } from "@/lib/reading-shelf-style";

export const dynamic="force-dynamic";
export async function GET(request:Request) {
 try {
  const user=await authenticatedReader(request);
  if(!user)return json({error:"Log in to sync your shelf style."},401);
  const rows=await readerRest<{style:unknown}[]>(request,ownRows("blk_reader_shelf_styles",user,"select=style&limit=1"));
  return json({style:rows.length?cleanShelfStyle(rows[0].style):null});
 } catch {return json({error:"Shelf style sync is unavailable."},503);}
}
export async function PUT(request:Request) {
 try {
  const user=await authenticatedReader(request);
  if(!user)return json({error:"Log in to sync your shelf style."},401);
  const raw=await request.text();
  if(raw.length>1000000)return json({error:"Shelf style is too large."},413);
  const payload=JSON.parse(raw);
  if(!payload?.style||typeof payload.style!=="object"||Array.isArray(payload.style))return json({error:"Choose a shelf style."},400);
  const style=cleanShelfStyle(payload.style);
  await readerRest(request,"blk_reader_shelf_styles?on_conflict=user_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({user_id:user,style,updated_at:new Date().toISOString()})});
  return json({style});
 } catch {return json({error:"Shelf style couldn't sync. Try again."},503);}
}
