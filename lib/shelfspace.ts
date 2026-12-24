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
  if (typeof value !== "string" || value.trim().length > limit || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(value)) throw Error("Check the length and formatting of your entries.");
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
// Explicit projection on both write and read. Never spread arbitrary account fields into public JSON.
export function safeCard(input: unknown): Space {
  const x = record(input);
  const name = field(x.name,40);
  if (!name || name.includes("@")) throw Error("Choose a profile name, not an email address.");
  const song = field(x.song,1000);
  const track = music(song);
  if (song && !track) throw Error("Paste a Spotify track or Apple Music song link, not an album or playlist.");
  return {
    name, bio:field(x.bio,260), mood:field(x.mood,64), genres:field(x.genres,100),
    theme:choice(x.theme,palettes), font:choice(x.font,fonts), pattern:choice(x.pattern,patterns),
    avatar:photo(x.avatar,110000), banner:photo(x.banner,240000), song:track?.href || "", songTitle:track ? field(x.songTitle ?? "", 120) : "",
    now:field(x.now,160), books:picks(x.books), authors:picks(x.authors),
    quotes:topFive(x.quotes).map(row => {
      const q = record(row);
      return { text:field(q.text,200), source:field(q.source,90) };
    }).filter(q => q.text),
    booksTitle:field(x.booksTitle,50)||blank.booksTitle, authorsTitle:field(x.authorsTitle,50)||blank.authorsTitle,
    quotesTitle:field(x.quotesTitle,50)||blank.quotesTitle, extraTitle:field(x.extraTitle,50)||blank.extraTitle,
    extras:topFive(x.extras).map(line => field(line,90)).filter(Boolean),
  };
}
export function safeSettings(input: unknown): Settings {
  const x = record(input);
  return { handle:safeHandle(x.handle), visibility:choice(x.visibility,["private","link","public"] as const), card:safeCard(x.card) };
}
// Shared app URLs must always point at the public production app. They
// must never inherit a staging, preview, or embedded page's origin.
export const PUBLIC_APP_ORIGIN = "https://theblkshelfapp.vercel.app";
export function linkFor(owner: Owner, _unusedOrigin?: string) {
  if (owner.visibility === "public") return PUBLIC_APP_ORIGIN+"/?reader="+encodeURIComponent(owner.handle);
  if (owner.visibility === "link" && owner.token && tokenPattern.test(owner.token)) return PUBLIC_APP_ORIGIN+"/#space="+owner.token;
  return "";
}
