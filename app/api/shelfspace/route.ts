import { authenticatedReader, readerJson as json } from "@/lib/reader-server";
import { readerRpc } from "@/lib/reader-storage";
import { handlePattern, tokenPattern, safeHandle, safeCard, safeSettings, type Owner, type Shared } from "@/lib/shelfspace";

export const dynamic = "force-dynamic";
const unavailable = () => json({ error:"ShelfSpace couldn't connect. Please try again." },503);
const denied = () => json({ error:"Log in again to edit your ShelfSpace." },401);
const hidden = () => json({ error:"This ShelfSpace is private or the link has changed." },404);
const invalid = () => json({ error:"Check your profile fields." },400);

export async function GET(request: Request) {
  try {
    if (!await authenticatedReader(request)) return denied();
    const data = await readerRpc<Owner|null>(request,"blk_space_mine",{});
    return json(data ? { ...safeSettings(data), revision:data.revision, token:data.token } : null);
  } catch { return unavailable(); }
}

export async function PUT(request: Request) {
  if (Number(request.headers.get("content-length")) > 420000) return invalid();
  try {
    if (!await authenticatedReader(request)) return denied();
    const body = await request.json().catch(() => null);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0) return invalid();
    let settings;
    try { settings = safeSettings(body); }
    catch (error) { return json({ error:error instanceof Error ? error.message : "Check your profile." },400); }
    const result = await readerRpc<{error?:string; revision:number; token:string|null}>(request,"blk_space_save",{
      p_handle:settings.handle, p_visibility:settings.visibility, p_card:settings.card,
      p_revision:body.revision, p_rotate:body.rotate === true,
    });
    if (result.error === "taken") return json({error:"That handle is taken. Try another."},409);
    if (result.error === "conflict") return json({error:"Your profile changed elsewhere. Reload before editing again."},409);
    if (result.error) return invalid();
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
