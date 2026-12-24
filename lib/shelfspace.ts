export const palettes = ["Espresso", "Rosewood", "Midnight", "Emerald", "Lavender", "Blush", "Hot Pink", "Cherry", "Plum", "Royal Blue", "Teal", "Sage", "Terracotta", "Butter Yellow", "Onyx"] as const;
export const fonts = ["Editorial", "Modern", "Typewriter"] as const;
export const patterns = ["Starry", "Gingham", "Sunset", "Leopard", "Zebra"] as const;
export type Mode = "private" | "link" | "public";
export type Space = {
  name: string; bio: string; mood: string; genres: string;
  theme: typeof palettes[number]; font: typeof fonts[number]; pattern: typeof patterns[number];
  avatar: string; banner: string; song: string; songTitle?: string; now: string; books: string[]; authors: string[];
  quotes: { text: string; source: string }[]; booksTitle: string; quotesTitle: string;
  authorsTitle: string; extraTitle: string; extras: string[];
};
export type Settings = { handle: string; visibility: Mode; card: Space };
export type Owner = Settings & { token: string | null; revision: number };
export type Shared = { handle: string; card: Space };
export const blank: Space = {
  name:"", bio:"", mood:"", genres:"", theme:"Espresso", font:"Editorial", pattern:"Starry",
  avatar:"", banner:"", song:"", songTitle:"", now:"", books:[], authors:[], quotes:[], extras:[],
  booksTitle:"My Top 5 books", authorsTitle:"My Top 5 authors", quotesTitle:"5 quotes that had me hollering",
  extraTitle:"My Top 5 book baes",
};
export const handlePattern = /^[a-z0-9][a-z0-9_]{2,23}$/;
export const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function music(raw: string) {
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
  const spotify = u.pathname.match(/^\/(?:intl-[a-z]{2}\/)?track\/([a-zA-Z0-9]{22})\/?$/);
  if (u.hostname === "open.spotify.com" && spotify) {
    return { service:"Spotify", href:"https://open.spotify.com/track/"+spotify[1], embed:"https://open.spotify.com/embed/track/"+spotify[1] };
  }
  const apple = u.pathname.match(/^\/([a-z]{2})\/(album|song)\/(?:[a-z0-9%_.~!()-]+\/)?(\d{1,18})\/?$/i);
  if (u.hostname !== "music.apple.com" || !apple) return null;
  const id = u.searchParams.get("i");
  if (apple[2] === "album" && !id || id && !/^\d{1,18}$/.test(id)) return null;
  const path = u.pathname + (id ? "?i="+id : "");
  return { service:"Apple Music", href:"https://music.apple.com"+path, embed:"https://embed.music.apple.com"+path };
}
function record(item: unknown) {
  if (!item || typeof item !== "object" || Array.isArray(item)) throw Error("Check your ShelfSpace details.");
  return item as Record<string, unknown>;
}
function field(value: unknown, limit: number) {
  if (typeof value !== "string") throw Error("Enter text in this field.");
  if (value.trim().length > limit) throw Error("Use no more than " + limit + " characters.");
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(value)) throw Error("Remove tabs or unsupported formatting; try pasting plain text.");
  return value.trim();
}
function choice<T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) throw Error("Choose one of the available options.");
  return value as T;
}
function topFive(value: unknown) {
  if (!Array.isArray(value) || value.length > 5) throw Error("Pick up to five.");
  return value as unknown[];
}
function picks(value: unknown) {
  const ids = topFive(value).map(id => field(id,160));
  if (ids.includes("") || new Set(ids).size !== ids.length) throw Error("Pick a different entry for each spot.");
  return ids;
}
function photo(value: unknown, limit: number) {
  if (value === "") return "";
  if (typeof value !== "string" || value.length > limit || !/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+=*$/i.test(value)) throw Error("Please choose a smaller photo.");
  return value;
}
export function safeHandle(input: unknown) {
  const value = field(input,24).toLowerCase();
  if (!handlePattern.test(value) || ["admin","administrator","theblkshelf","moderator","support","official","blkshelf"].includes(value)) {
    throw Error("Choose a handle with 3–24 letters, numbers or underscores, starting with a letter or number. Staff names are reserved.");
  }
  return value;
}
export type ProfileIssue = { field: string; message: string };
export class ProfileFieldError extends Error {
  field: string;
  constructor(field: string, message: string) { super(message); this.field=field; }
}
function checked<T>(key: string, label: string, run: () => T, fallback: T, issues?: ProfileIssue[]): T {
  try { return run(); }
  catch (error) {
    const message = label + ": " + (error instanceof Error ? error.message : "Review this field.");
    if (!issues) throw new ProfileFieldError(key, message);
    issues.push({field:key, message});
    return fallback;
  }
}
// Explicit projection on both write and read. Never spread arbitrary account fields into public JSON.
export function safeCard(input: unknown, issues?: ProfileIssue[]): Space {
  const x = record(input);
  const check = <T,>(key:string,label:string,run:()=>T,fallback:T) => checked(key,label,run,fallback,issues);
  const text = (key:string,label:string,limit:number) => check(key,label,()=>field(x[key],limit),"");
  const name = check("name","Profile name",()=>{
    const value = field(x.name,40);
    if (!value) throw Error("Enter a profile name.");
    if (value.includes("@")) throw Error("Use a display name, not an email address.");
    return value;
  },"");
  const bio=text("bio","About me",260), mood=text("mood","Reading mood",64), genres=text("genres","Favorite genres",100);
  const theme=check("theme","Profile color",()=>choice(x.theme,palettes),blank.theme);
  const font=check("font","Lettering",()=>choice(x.font,fonts),blank.font);
  const pattern=check("pattern","Banner pattern",()=>choice(x.pattern,patterns),blank.pattern);
  const avatar=check("avatar","Profile picture",()=>photo(x.avatar,110000),"");
  const banner=check("banner","Custom banner",()=>photo(x.banner,240000),"");
  const song=check("song","Profile song",()=>{
    const value=field(x.song,1000), track=music(value);
    if (value && !track) throw Error("Paste the share link for an individual Spotify track or Apple Music song, not an album or playlist.");
    return track?.href || "";
  },"");
  const songTitle=song ? check("songTitle","Track name",()=>field(x.songTitle??"",120),"") : "";
  const now=text("now","Currently reading",160);
  const booksTitle=text("booksTitle","Top books section title",50)||blank.booksTitle;
  const books=check("books","Top books",()=>picks(x.books),[] as string[]);
  const authorsTitle=text("authorsTitle","Top authors section title",50)||blank.authorsTitle;
  const authors=check("authors","Top authors",()=>picks(x.authors),[] as string[]);
  const quotesTitle=text("quotesTitle","Quotes section title",50)||blank.quotesTitle;
  const quotes=check("quotes","Funniest quotes",()=>topFive(x.quotes),[] as unknown[]).map((row,i)=>{
    const q=check("quotes","Quote "+(i+1),()=>record(row),{} as Record<string,unknown>);
    return {text:check("quotes."+i+".text","Quote "+(i+1),()=>field(q.text,200),""),source:check("quotes."+i+".source","Quote "+(i+1)+" book & author",()=>field(q.source,90),"")};
  }).filter(q=>q.text);
  const extraTitle=text("extraTitle","Your own Top 5 category",50)||blank.extraTitle;
  const extras=check("extras","Your own Top 5",()=>topFive(x.extras),[] as unknown[]).map((line,i)=>check("extras."+i,"Top 5 entry "+(i+1),()=>field(line,90),"")).filter(Boolean);
  return {name,bio,mood,genres,theme,font,pattern,avatar,banner,song,songTitle,now,books,authors,quotes,booksTitle,authorsTitle,quotesTitle,extraTitle,extras};
}
export function safeSettings(input: unknown, issues?: ProfileIssue[]): Settings {
  const x = record(input);
  const handle=checked("handle","Username",()=>safeHandle(x.handle),"",issues);
  const card=safeCard(x.card,issues);
  const visibility=checked("visibility","Profile visibility",()=>choice(x.visibility,["private","link","public"] as const),"private" as Mode,issues);
  return {handle,visibility,card};
}
export function profileIssues(input: Settings): ProfileIssue[] {
  const issues: ProfileIssue[]=[];
  safeSettings(input,issues);
  return issues;
}
// Shared app URLs must always point at the public production app. They
// must never inherit a staging, preview, or embedded page's origin.
export const PUBLIC_APP_ORIGIN = "https://theblkshelfapp.vercel.app";
export function linkFor(owner: Owner, _unusedOrigin?: string) {
  if (owner.visibility === "public") return PUBLIC_APP_ORIGIN+"/?reader="+encodeURIComponent(owner.handle);
  if (owner.visibility === "link" && owner.token && tokenPattern.test(owner.token)) return PUBLIC_APP_ORIGIN+"/#space="+owner.token;
  return "";
}
