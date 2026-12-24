import { authenticatedReader, readerJson as json } from "@/lib/reader-server";
import { readerRpc } from "@/lib/reader-storage";
import { handlePattern, tokenPattern, safeHandle, safeCard, safeSettings, ProfileFieldError, type Owner, type Shared } from "@/lib/shelfspace";

export const dynamic = "force-dynamic";
const unavailable = () => json({ error:"ShelfSpace couldn't connect. Please try again." },503);
const denied = () => json({ error:"Log in again to edit your ShelfSpace." },401);
const hidden = () => json({ error:"This ShelfSpace is private or the link has changed." },404);
const tooLarge = () => json({error:"Your profile is too large to save. Choose smaller profile and banner pictures, then try again."},413);
const fieldError = (field:string,error:string,status=400) => json({field,error},status);

export async function GET(request: Request) {
  try {
    if (!await authenticatedReader(request)) return denied();
    const data = await readerRpc<Owner|null>(request,"blk_space_mine",{});
    return json(data ? { ...safeSettings(data), revision:data.revision, token:data.token } : null);
  } catch { return unavailable(); }
}

export async function PUT(request: Request) {
  if (Number(request.headers.get("content-length")) > 420000) return tooLarge();
  try {
    if (!await authenticatedReader(request)) return denied();
    const body = await request.json().catch(() => null);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0) return json({error:"Your editing session is out of date. Reload your profile before saving again."},409);
    let settings;
    try { settings = safeSettings(body); }
    catch (error) {
      if(error instanceof ProfileFieldError) return fieldError(error.field,error.message);
      return json({error:"The profile data could not be read. Reload your profile and try again."},400);
    }
    const result = await readerRpc<{error?:string; revision:number; token:string|null}>(request,"blk_space_save",{
      p_handle:settings.handle, p_visibility:settings.visibility, p_card:settings.card,
      p_revision:body.revision, p_rotate:body.rotate === true,
    });
    if (result.error === "taken") return fieldError("handle","Username: That username is already taken. Try another.",409);
    if (result.error === "conflict") return json({error:"Your profile changed elsewhere. Reload before editing again."},409);
    if(result.error === "too_large") return tooLarge();
    if(result.error === "invalid_name") return fieldError("name","Profile name: Enter a display name of 1–40 characters, not an email address.");
    if(result.error === "invalid_song_title") return fieldError("songTitle","Track name: Enter a title of up to 120 characters.");
    if(result.error === "invalid_books") return fieldError("books","Top books: Choose up to five books.");
    if(result.error === "invalid_authors") return fieldError("authors","Top authors: Choose up to five authors.");
    if(result.error === "invalid_quotes") return fieldError("quotes","Funniest quotes: Add up to five quotes.");
    if(result.error === "invalid_extras") return fieldError("extras","Your own Top 5: Add up to five entries.");
    if(result.error) return json({error:"The server could not accept your profile details. Your changes have not been saved; try again or contact support if the issue continues."},400);
    return json({ ...settings, revision:result.revision, token:result.token });
  } catch { return unavailable(); }
}

// POST keeps link-only tokens out of paths and query strings.
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > 512) return hidden();
  const body = await request.json().catch(() => null);
  const handle = body?.handle ?? null;
  const token = body?.token ?? null;
  if (handle === null ? typeof token !== "string" || !tokenPattern.test(token)
      : token !== null || typeof handle !== "string" || !handlePattern.test(handle)) return hidden();
  try {
    const data = await readerRpc<Shared|null>(request,"blk_space_shared",{p_handle:handle,p_token:token});
    if (!data) return hidden();
    return json({ handle:safeHandle(data.handle), card:safeCard(data.card) });
  } catch { return unavailable(); }
}
