import { authenticatedReader, readerJson as json, validBookId } from "@/lib/reader-server";
import { allOwnRows, ownRows, readerRest, readerRpc } from "@/lib/reader-storage";
import { emptyGoals, safeGoals, validDay, type GoalData, type GoalSummary } from "@/lib/reading-goals";
import { handlePattern, tokenPattern } from "@/lib/shelfspace";
export const dynamic="force-dynamic";
const unavailable=()=>json({error:"Reading goals aren't ready to sync yet. Please try again shortly."},503);
const denied=()=>json({error:"Log in to manage your reading goals."},401);
type GoalRow={monthly_books:number;yearly_books:number;monthly_authors:number;yearly_authors:number;shared:boolean};
async function load(request:Request,user:string):Promise<GoalData>{
  const [goalRows,rows]=await Promise.all([
    readerRest<GoalRow[]>(request,ownRows("blk_shelf_reading_goals",user,"select=monthly_books,yearly_books,monthly_authors,yearly_authors,shared&limit=1")),
    allOwnRows<{book_id:string;completed_on:string|null}>(request,"blk_shelf_reader_shelves",user,"select=book_id,completed_on&status=eq.Finished&order=book_id")
  ]);
  const g=goalRows[0];
  return {goals:g?{monthlyBooks:g.monthly_books,yearlyBooks:g.yearly_books,monthlyAuthors:g.monthly_authors,yearlyAuthors:g.yearly_authors,shared:g.shared}:{...emptyGoals},completions:rows.map(r=>({bookId:r.book_id,completedOn:r.completed_on}))};
}
export async function GET(request:Request){
  try{const user=await authenticatedReader(request);if(!user)return denied();return json(await load(request,user));}catch{return unavailable();}
}
export async function PUT(request:Request){
  try{
    const user=await authenticatedReader(request);if(!user)return denied();
    const body=await request.json().catch(()=>null);
    if(body?.action==="targets"){
      let g;try{g=safeGoals(body.goals);}catch(e){return json({error:e instanceof Error?e.message:"Check your goals."},400);}
      await readerRest(request,"blk_shelf_reading_goals?on_conflict=user_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({user_id:user,monthly_books:g.monthlyBooks,yearly_books:g.yearlyBooks,monthly_authors:g.monthlyAuthors,yearly_authors:g.yearlyAuthors,shared:g.shared})});
    }else if(body?.action==="date"&&validBookId(body.bookId)&&(body.completedOn===null||validDay(body.completedOn))){
      const rows=await readerRest<{book_id:string}[]>(request,ownRows("blk_shelf_reader_shelves",user,"book_id=eq."+encodeURIComponent(body.bookId.trim())+"&status=eq.Finished&select=book_id"),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({completed_on:body.completedOn})});
      if(!rows.length)return json({error:"Choose a book you've marked Read."},404);
    }else return json({error:"Check your reading goal or finish date."},400);
    return json(await load(request,user));
  }catch{return unavailable();}
}
export async function POST(request:Request){
  try{
    const body=await request.json().catch(()=>null);
    const handle=body?.handle??null,token=body?.token??null;
    if(handle===null?typeof token!=="string"||!tokenPattern.test(token):token!==null||typeof handle!=="string"||!handlePattern.test(handle))return json(null);
    // The scoped RPC returns only aggregates and independently checks profile visibility and opt-in.
    return json(await readerRpc<Omit<GoalSummary,"undatedBooks">|null>(request,"blk_shelf_shared_reading_goals",{p_handle:handle,p_token:token}));
  }catch{return unavailable();}
}
