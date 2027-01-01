"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, BookOpen, CalendarDays, ChevronDown, ChevronRight, Dices, ExternalLink, Eye, EyeOff, Heart, Home, LibraryBig, LoaderCircle, LockKeyhole, LogIn, LogOut, Music2, RefreshCw, Search, Share2, ShoppingBag, Sparkles, Star, UserRound, UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { createReaderAccount, discardReaderRecovery, readerDisplayName, requestReaderPasswordReset, resetReaderPassword, resendReaderConfirmation, restoreReaderSession, signInReader, signOutReader, type ReaderSession } from "@/lib/reader-auth";
import { externalUrl } from "@/lib/external-links";
import { BookReviews } from "@/components/book-reviews";
import { ReaderProfile } from "@/components/reader-profile";
import { ProfileSearch } from "@/components/shelf-social";
import { handlePattern, PUBLIC_APP_ORIGIN } from "@/lib/shelfspace";
import { MySpace, SharedSpace } from "@/components/shelfspace";
import { ReadingBookshelf } from "@/components/reading-bookshelf";
import { shelfSections } from "@/lib/reading-shelf-style";
import { watchAppUpdates } from "@/lib/app-updates";
import { readerApi } from "@/lib/reader-api-client";
import { AuthorShelf, AuthorAccount } from "@/components/author-shelf";
import { NotificationInbox, type InboxNotice } from "@/components/notification-inbox";
import { ShelflingReminder } from "@/components/shelfling-reminder";
import { disconnectDraftDevice } from "@/lib/draft-notifications";
import { upcomingAuthorBooks } from "@/lib/author-releases";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase-config";


function HomeWebsiteFooter() {
  const groups = [
    { title: "Explore", links: [{"href":"https://www.theblkshelf.com/index.html","label":"Home"},{"href":"https://www.theblkshelf.com/library.html","label":"Library"},{"href":"https://www.theblkshelf.com/author-directory.html","label":"Author Directory"},{"href":"https://www.theblkshelf.com/featured-authors.html","label":"Featured Authors"},{"href":"https://www.theblkshelf.com/events.html","label":"Events"}] },
    { title: "Resources", links: [{"href":"https://www.theblkshelf.com/about.html","label":"About"},{"href":"https://www.theblkshelf.com/faq.html","label":"FAQs"},{"href":"https://www.theblkshelf.com/submit-author.html","label":"Submit Author"},{"href":"https://www.theblkshelf.com/submit-event.html","label":"Submit Event"}] },
  ];
  return <footer className="app-home-website-footer" aria-label="The BLK Shelf website links">
    <style>{`
      .app-home-website-footer{box-sizing:border-box;margin-top:2rem;padding:2rem 1.25rem 2.5rem;background:linear-gradient(135deg,#17100c,#100b08 55%,#20140b);border-top:1px solid rgba(216,163,93,.24);color:#e3d2c0;}
      .app-home-website-footer .website-footer-grid{display:grid;gap:2.15rem;grid-template-columns:minmax(0,1fr);max-width:68rem;margin:0 auto;}
      .app-home-website-footer h2{font-family:Arial,Helvetica,sans-serif;font-size:.94rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#d8a35d;margin:0 0 1rem;line-height:1.4;}
      .app-home-website-footer .website-footer-links{display:flex;flex-direction:column;gap:.2rem;}
      .app-home-website-footer .website-footer-links a{display:flex;align-items:center;min-height:44px;width:fit-content;max-width:100%;font-family:Georgia,'Times New Roman',serif;font-size:1.17rem;line-height:1.35;color:#e3d2c0;text-decoration:none;overflow-wrap:anywhere;}
      .app-home-website-footer .website-footer-links a:hover{text-decoration:underline;color:#f6e7d5;}
      .app-home-website-footer .website-footer-socials{display:flex;flex-wrap:wrap;gap:.75rem;margin-bottom:1.45rem;}
      .app-home-website-footer .website-footer-socials a{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border:1px solid rgba(216,163,93,.42);border-radius:50%;color:#d8a35d;background:rgba(216,163,93,.05);text-decoration:none;}
      .app-home-website-footer .website-footer-socials a:hover{background:rgba(216,163,93,.14);}
      .app-home-website-footer .website-footer-instagram{width:21px;height:21px;border:2px solid currentColor;border-radius:6px;position:relative;box-sizing:border-box;}
      .app-home-website-footer .website-footer-instagram::before{content:"";position:absolute;width:9px;height:9px;top:4px;left:4px;border:2px solid currentColor;border-radius:50%;box-sizing:border-box;}
      .app-home-website-footer .website-footer-instagram::after{content:"";position:absolute;width:3px;height:3px;top:2px;right:2px;background:currentColor;border-radius:50%;}
      .app-home-website-footer .website-footer-email{width:22px;height:16px;border:2px solid currentColor;border-radius:3px;position:relative;overflow:hidden;box-sizing:border-box;}
      .app-home-website-footer .website-footer-email::after{content:"";position:absolute;width:13px;height:13px;left:2px;top:-8px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg);box-sizing:border-box;}
      .app-home-website-footer .website-footer-shop{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:48px;padding:.75rem 1.3rem;border-radius:999px;background:#d8a35d;color:#17100c;font:700 1.23rem/1.15 Georgia,'Times New Roman',serif;text-decoration:none;}
      .app-home-website-footer .website-footer-shop:hover{background:#edba78;}
      .app-home-website-footer a:focus-visible{outline:2px solid #f6e7d5;outline-offset:4px;}
      @media(min-width:600px){.app-home-website-footer{padding:2.5rem 2rem 3rem;}.app-home-website-footer .website-footer-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}
      @media(min-width:880px){.app-home-website-footer .website-footer-grid{grid-template-columns:1fr 1fr 1fr;}}
    `}</style>
    <div className="website-footer-grid">
      {groups.map(group => <nav key={group.title} aria-label={group.title + " website links"}>
        <h2>{group.title}</h2><div className="website-footer-links">{group.links.map(link => <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</div>
      </nav>)}
      <section aria-label="Follow The BLK Shelf">
        <h2>Follow Us</h2>
        <div className="website-footer-socials">
          <a href="https://instagram.com/theblkshelf" aria-label="Instagram" target="_blank" rel="noopener noreferrer"><span className="website-footer-instagram" aria-hidden="true" /></a>
          <a href="https://tiktok.com/@the.blk.shelf" aria-label="TikTok" target="_blank" rel="noopener noreferrer"><Music2 size={22} aria-hidden="true" /></a>
          <a href="mailto:theblkshelfbooks@gmail.com" aria-label="Email"><span className="website-footer-email" aria-hidden="true" /></a>
        </div>
        <a className="website-footer-shop" href="https://the-blk-shelf.square.site/" target="_blank" rel="noopener noreferrer"><ShoppingBag size={22} aria-hidden="true" />Shop BLK</a>
      </section>
    </div>
  </footer>;
}

const DEFAULT_COVER = `${SUPABASE_URL}/storage/v1/object/public/defaults/cover-default.jpg`;
const DEFAULT_AUTHOR = `${SUPABASE_URL}/storage/v1/object/public/defaults/author-default.jpg`;
const LOGO = `${SUPABASE_URL}/storage/v1/object/public/logo/blkshelf-seal-cream.png`;
const SHELF_KEY = "the-blk-shelf-reader-shelf";
const CORE_VIBES = ["Everybody Got Issues", "Emotional Damage", "Plot gonna Plot", "Character-Driven", "Dark & Twisted", "Healing / Redemption"];

type View = "home" | "trending" | "discover" | "search" | "authors" | "events" | "randomizer" | "shelf" | "profile" | "webpage" | "space";
type DiscoverMode = "all" | "trending" | "new" | "upcoming" | "exclusives";
type ShelfStatus = "Want to Read" | "Reading" | "Finished" | "Favorites";
type PendingShelfAction = { bookId: string; status?: ShelfStatus | null; favorite?: boolean };
type ShelfData = { shelf: Record<string, ShelfStatus>; favorites: string[] };
type AuthorPreferences = { authorIds: string[]; dismissedBookIds: string[] };
type RawBook = {
  Book_ID?: string; Author_ID?: string; Author_Name?: string; Title?: string; CoverImagePath?: string;
  Genre?: string; Sub_Genres?: string; Vibes?: string; Spice_Level?: string; Age_Range?: string;
  "Release/Expected_Release_Date"?: string; Representation?: string; Word_Count?: number | null;
  Page_Count?: number | null; Series_Name?: string | null; Series_Number?: number | string | null; Available_Formats?: string; Description?: string;
  BLK_Shelf_Exclusive?: boolean | string | null;
  Website_Link?: string; Amazon_Link?: string; BN_Link?: string; Bookfunnel_Link?: string;
  Kobo_Link?: string; Apple_Books_Link?: string; Other_Link?: string; Audiobook_Link?: string;
};
type RawAuthor = { AUTHOR_ID?: string; AUTHOR_NAME?: string; GENRES?: string; AUTHORIMAGEPATH?: string };
type RawFeatured = { Month_Key?: string; Author_ID?: string };
type RawRanking = { Book_ID?: string; Rank?: number; Week_Key?: string };
type Book = {
  id: string; authorId: string; author: string; title: string; cover: string; genre: string;
  subGenres: string[]; vibes: string[]; spice: string; ageRange: string; releaseDate: string;
  representation: string; formats: string; exclusive?: boolean; seriesNumber?: number | null;
};
type BookDetail = Book & {
  description: string; pageCount?: number | null; wordCount?: number | null; seriesName?: string | null;
  links: { label: string; url: string }[];
};
type Author = { id: string; name: string; genres: string[]; image: string };

type Screen = { view: View; discoverMode?: DiscoverMode; page?: { title: string; url: string }; book?: Book; address?: {handle?:string;token?:string} };
type Visit = Screen & { id: number; top: number; sheetTop: number; rows: number[] };
const screenNames: Record<View, string> = {
  home: "Home", trending: "Trending", search: "Search", discover: "Discover",
  authors: "Authors", events: "Events", randomizer: "Randomizer", shelf: "Reading List",
  profile: "My Shelf", webpage: "Previous page", space: "Reader profile",
};

// Only the visit number goes into browser history. Keep the reading trail in memory.
function useReadingTrail() {
  const visits = useRef<Visit[]>([{ view: "home", id: 0, top: 0, sheetTop: 0, rows: [] }]);
  const pointer = useRef(0);
  const serial = useRef(0);
  const session = useRef("");
  const pending = useRef(false);
  const [current, setCurrent] = useState(visits.current[0]);
  const path = visits.current.slice(0, pointer.current + 1);
  const previous = path[path.length - 2];

  function remember() {
    const item = visits.current[pointer.current];
    item.top = window.scrollY;
    item.sheetTop = document.querySelector(".sheet-scroll")?.scrollTop ?? 0;
    item.rows = Array.from(document.querySelectorAll<HTMLElement>(
      "[data-shelf-screen]:not([hidden]) :is(.book-row,.author-row,.vibe-scroll,.filter-chips,.ss-shelf)"
    ), row => row.scrollLeft);
  }
  function visit(next: Screen) {
    if (pending.current) return;
    const old = visits.current[pointer.current];
    if (next.view === old.view && !next.page && !next.book && !next.address && !old.book) return;
    remember();
    const item: Visit = { ...next, id: ++serial.current, top: next.book ? old.top : 0,
      rows: next.book ? old.rows : [], sheetTop: 0 };
    if (next.address) {
      const sharedUrl = next.address.handle ? "/?reader="+encodeURIComponent(next.address.handle) : "/#space="+encodeURIComponent(next.address.token||"");
      if (old.view==="home" && pointer.current===0 && /(?:[?&]reader=|#space=)/.test(window.location.href)) window.history.replaceState(window.history.state, "", window.location.pathname);
      window.history.pushState({ shelfTrail: session.current, visit: item.id }, "", sharedUrl);
    } else {
      window.history.pushState({ shelfTrail: session.current, visit: item.id }, "", old.view==="space" && !next.book ? window.location.pathname : window.location.href);
    }
    visits.current.splice(++pointer.current, Infinity, item);
    setCurrent(item);
  }
  function back() {
    if (pending.current || !pointer.current) return;
    const state = window.history.state;
    if (state?.shelfTrail === session.current && state.visit === visits.current[pointer.current].id) {
      pending.current = true;
      window.history.back();
    } else {
      setCurrent(visits.current[--pointer.current]);
    }
  }
  useEffect(() => {
    const history = window.history;
    const restoration = history.scrollRestoration;
    history.scrollRestoration = "manual";
    if (!session.current) {
      session.current = window.crypto.randomUUID?.() ?? String(Date.now());
      history.replaceState({ ...history.state, shelfTrail: session.current, visit: 0 }, "");
    }
    function pop(event: PopStateEvent) {
      pending.current = false;
      if (event.state?.shelfTrail !== session.current) return;
      const index = visits.current.findIndex(item => item.id === event.state.visit);
      if (index < 0 || index === pointer.current) return;
      remember();
      pointer.current = index;
      setCurrent(visits.current[index]);
    }
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      history.scrollRestoration = restoration;
    };
  }, []);
  useLayoutEffect(() => {
    if (!session.current) return;
    function restore() {
      window.scrollTo({ top: current.top, behavior: "instant" });
      document.querySelectorAll<HTMLElement>(
        "[data-shelf-screen]:not([hidden]) :is(.book-row,.author-row,.vibe-scroll,.filter-chips,.ss-shelf)"
      ).forEach((row, index) => { row.scrollLeft = current.rows[index] ?? 0; });
      const sheet = document.querySelector(".sheet-scroll");
      if (current.book && sheet) sheet.scrollTop = current.sheetTop;
    }
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [current]);
  return { current, previous, path, visit, back };
}

// Intercept only internal reader destinations, before the embedded document
// navigates away. The original list, its filters and its scroll stay mounted.
function connectReaderLinks(doc: Document, openPage: (title: string, url: string) => void, back: () => void) {
  const names: Record<string, string> = {
    book: "Book Spotlight", author: "Author", event: "Event", events: "Events",
    library: "Library", "author-directory": "Author Directory", randomizer: "Book Randomizer",
    "featured-authors": "Featured Authors", index: "The BLK Shelf", about: "About", faq: "Help",
  };
  doc.addEventListener("click", event => {
    const target = event.target as Element | null;
    if (!target?.closest || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (target.closest("button, input, select, textarea, [data-favorite-id], [data-author-favorite-id], [data-share-id]")) return;
    const link = target.closest<HTMLAnchorElement>("a[href]");
    const card = target.closest<HTMLElement>("article.book[data-book-id],article.mini-book[data-book-id]");
    let url: URL;
    if (link) {
      if (!link.getAttribute("href") || link.getAttribute("href")?.startsWith("#") || link.hasAttribute("download")) return;
      url = new URL(link.href, doc.baseURI);
      if (url.origin !== window.location.origin && !["https://theblkshelf.com", "https://www.theblkshelf.com"].includes(url.origin)) return;
      if (url.origin === window.location.origin && !url.pathname.startsWith("/mirror/")) return;
    } else if (card?.dataset.bookId) {
      const fromAuthor = card.classList.contains("mini-book");
      const source = new URL(doc.URL).searchParams.get("source");
      const featured = source === "landing_featured_authors" || source === "featured_authors_page";
      url = new URL("book.html", doc.baseURI);
      url.searchParams.set("id", card.dataset.bookId);
      url.searchParams.set("source", fromAuthor ? (featured ? "author_page_from_featured" : "author_page") : "library");
    } else return;
    const key = url.pathname.match(/^\/(?:mirror\/)?([a-z-]+)(?:\.html)?\/?$/)?.[1];
    if (!key || !Object.hasOwn(names, key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (key === "events" && doc.location.pathname.endsWith("/event.html") && link?.textContent?.trim() === "Back to Events") {
      back();
      return;
    }
    openPage(names[key], `/mirror/${key}.html${url.search}${url.hash}`);
  }, true);
}

function normalizeShelf(value: unknown): Record<string, ShelfStatus> {
  if (!value || typeof value !== "object") return {};
  const valid = new Set<ShelfStatus>(["Want to Read", "Reading", "Finished", "Favorites"]);
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .map(([bookId, status]) => [bookId, status === "Loved It" ? "Favorites" : status] as const)
      .filter((entry): entry is [string, ShelfStatus] => Boolean(entry[0]) && valid.has(entry[1] as ShelfStatus)),
  );
}

async function shelfRequest(session: ReaderSession, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown, bookId?: string) {
  const query = bookId ? `?bookId=${encodeURIComponent(bookId)}` : "";
  const response = await fetch(`/api/shelf${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = (await response.json().catch(() => ({}))) as { shelf?: unknown; favorites?: string[]; error?: string };
  if (!response.ok) throw new Error(payload.error || "Your shelf couldn't be updated.");
  const normalized = normalizeShelf(payload.shelf);
  const favorites = Array.isArray(payload.favorites) ? payload.favorites.filter((id) => typeof id === "string") : Object.keys(normalized).filter((id) => normalized[id] === "Favorites");
  return { shelf: Object.fromEntries(Object.entries(normalized).map(([id, status]) => [id, status === "Favorites" ? "Want to Read" : status])) as Record<string, ShelfStatus>, favorites };
}

function list(value?: string | null) {
  return String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}
function coverUrl(path?: string) {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/covers/${encodeURIComponent(path)}` : DEFAULT_COVER;
}
function authorUrl(path?: string) {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/authors/${encodeURIComponent(path)}` : DEFAULT_AUTHOR;
}
function toBook(row: RawBook): Book {
  return {
    id: row.Book_ID ?? "", authorId: row.Author_ID ?? "", author: row.Author_Name || "Independent Author",
    title: row.Title || "Untitled", cover: coverUrl(row.CoverImagePath), genre: row.Genre || "Book",
    subGenres: list(row.Sub_Genres), vibes: list(row.Vibes), spice: row.Spice_Level || "",
    ageRange: row.Age_Range || "", releaseDate: row["Release/Expected_Release_Date"] || "",
    representation: row.Representation || "", formats: row.Available_Formats || "", exclusive: ["true", "yes"].includes(String(row.BLK_Shelf_Exclusive).trim().toLowerCase()), seriesNumber: seriesPosition(row.Series_Number),
  };
}
function toDetail(row: RawBook): BookDetail {
  const links = [
    ["Author website", row.Website_Link], ["Amazon", row.Amazon_Link], ["Barnes & Noble", row.BN_Link],
    ["BookFunnel", row.Bookfunnel_Link], ["Kobo", row.Kobo_Link], ["Apple Books", row.Apple_Books_Link],
    ["Audiobook", row.Audiobook_Link], ["Other retailer", row.Other_Link],
  ].map(([label, url]) => ({ label: label || "Retailer", url: externalUrl(url) })).filter((link) => link.url);
  return { ...toBook(row), description: row.Description || "More details are coming to the shelf soon.", pageCount: row.Page_Count, wordCount: row.Word_Count, seriesName: row.Series_Name, links };
}
async function fetchPaged<T>(path: string, maxPages = 8): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * 500;
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      cache: "no-store",
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, Accept: "application/json", Range: `${from}-${from + 499}` },
    });
    if (!response.ok) throw new Error(`Shelf request failed: ${response.status}`);
    const pageRows = (await response.json()) as T[];
    rows.push(...pageRows);
    if (pageRows.length < 500) break;
  }
  return rows;
}
async function latestRankings(): Promise<RawRanking[]> {
  const [latest] = await fetchPaged<RawRanking>(
    "public_weekly_rankings?select=Week_Key&Week_Key=not.is.null&order=Week_Key.desc&limit=1", 1
  );
  if (!latest?.Week_Key) return [];
  const week = encodeURIComponent(latest.Week_Key);
  return fetchPaged<RawRanking>(
    `public_weekly_rankings?select=Book_ID,Rank&Week_Key=eq.${week}&order=Rank.asc,Book_ID.asc`, Infinity
  );
}

function matchRankings(rows: RawRanking[], books: Book[]) {
  const catalog = new Map(books.map(book => [book.id, book]));
  const ranked: { book: Book; rank: number }[] = [];
  for (const row of rows) {
    const book = row.Book_ID && catalog.get(row.Book_ID);
    const rank = Number(row.Rank);
    if (!book || !Number.isInteger(rank) || rank < 1) continue;
    ranked.push({ book, rank });
    catalog.delete(book.id);
  }
  return ranked;
}

function dateValue(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
function dateLabel(value: string) {
  const date = dateValue(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  return date ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date) : "";
}
type RelatedBooksResult = Book[] | "loading" | "error";

function seriesPosition(value: RawBook["Series_Number"]): number | null {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function orderSeriesBooks(rows: RawBook[]): Book[] {
  // Match the website's cross-author series grouping; do not guess missing positions.
  const unique = new Map(rows.map(row => [row.Book_ID, row]));
  return Array.from(unique.values()).filter(row => Boolean(row.Book_ID)).sort((a, b) => {
    const first = seriesPosition(a.Series_Number) ?? Infinity;
    const second = seriesPosition(b.Series_Number) ?? Infinity;
    if (first !== second) return first - second;
    return String(a["Release/Expected_Release_Date"] || "").localeCompare(String(b["Release/Expected_Release_Date"] || "")) || String(a.Book_ID).localeCompare(String(b.Book_ID));
  }).map(toBook);
}

function orderOtherBooks(rows: RawBook[], currentId: string): Book[] {
  const unique = new Map(rows.filter(row=>row.Book_ID && row.Book_ID!==currentId).map(row=>[row.Book_ID,row]));
  const dateFor = (row: RawBook) => dateValue(row["Release/Expected_Release_Date"] || "")?.getTime() ?? -Infinity;
  return Array.from(unique.values()).sort((a,b)=>{
    const first = dateFor(a), second = dateFor(b);
    return first===second ? String(a.Book_ID).localeCompare(String(b.Book_ID)) : second-first;
  }).slice(0,4).map(toBook);
}

function RelatedBookRail({items, currentId, series, onOpen}: {items: Book[]; currentId: string; series?: boolean; onOpen: (book: Book) => void}) {
  return <ul className="flex list-none gap-3 overflow-x-auto pb-2" aria-label={series ? "Books in series order" : "Other books by this author"} tabIndex={0}>
    {items.map(item => {
      const current = item.id === currentId;
      const subtitle = series && item.seriesNumber != null ? "Book " + item.seriesNumber : dateLabel(item.releaseDate);
      const content = <><img className="aspect-[2/3] w-full rounded-md object-contain" src={item.cover} alt="" loading="lazy" onError={event=>{if(event.currentTarget.src!==DEFAULT_COVER)event.currentTarget.src=DEFAULT_COVER;}}/><strong className="mt-2 block break-words text-sm leading-snug">{item.title}</strong>{subtitle && <span className="mt-1 block text-xs text-[#dccbbb]">{subtitle}</span>}{current && <span className="mt-2 inline-block rounded-full bg-[#f1c37d] px-2 py-1 text-xs font-semibold text-[#27180e]">Current book</span>}</>;
      return <li key={item.id} className="w-[clamp(7.5rem,36vw,10rem)] shrink-0" aria-current={current ? "true" : undefined}>
        {current ? <div className="h-full rounded-xl border border-[#e1af69] bg-[#35281c] p-2">{content}</div> : <button type="button" className="h-full w-full rounded-xl border border-[#81664b] bg-[#30231b] p-2 text-left text-[#f5eae0] hover:border-[#e1af69] focus-visible:ring-2 focus-visible:ring-[#e1af69]" aria-label={"Open " + item.title + (series && item.seriesNumber != null ? ", book " + item.seriesNumber : "")} onClick={()=>onOpen(item)}>{content}</button>}
      </li>;
    })}
  </ul>;
}

function RelatedBooks({book,onOpen,onAuthor}: {book: BookDetail; onOpen:(book:Book)=>void; onAuthor:()=>void}) {
  const [series,setSeries] = useState<RelatedBooksResult>(book.seriesName?.trim() ? "loading" : []);
  const [other,setOther] = useState<RelatedBooksResult>(book.authorId ? "loading" : []);
  const [seriesRetry,retrySeries] = useState(0);
  const [authorRetry,retryAuthor] = useState(0);
  useEffect(()=>{
    if (!book.seriesName?.trim()) {setSeries([]);return;}
    let active = true;
    setSeries("loading");
    fetchPaged<RawBook>("public_books?select=*&Series_Name=eq." + encodeURIComponent(book.seriesName) + "&Is_Live=eq.Yes&order=Series_Number.asc,Book_ID.asc", Infinity)
      .then(rows=>{if(active)setSeries(orderSeriesBooks(rows));})
      .catch(()=>{if(active)setSeries("error");});
    return ()=>{active=false;};
  },[book.id,book.seriesName,seriesRetry]);
  useEffect(()=>{
    if (!book.authorId) {setOther([]);return;}
    let active = true;
    setOther("loading");
    fetchPaged<RawBook>("public_books?select=*&Author_ID=eq." + encodeURIComponent(book.authorId) + "&Is_Live=eq.Yes&Book_ID=neq." + encodeURIComponent(book.id) + "&order=Book_ID.asc", Infinity)
      .then(rows=>{if(active)setOther(orderOtherBooks(rows,book.id));})
      .catch(()=>{if(active)setOther("error");});
    return ()=>{active=false;};
  },[book.id,book.authorId,authorRetry]);
  return <>
    {book.seriesName?.trim() && (!Array.isArray(series) || series.length > 1) && <section className="detail-section" aria-label="Books in this series">
      <h3>{book.seriesName}</h3>
      {series === "loading" ? <p role="status">Loading series…</p> : series === "error" ? <p role="alert">Couldn't load the series. <button type="button" className="text-action" onClick={()=>retrySeries(n=>n+1)}>Try again</button></p> : <><p className="mb-3 text-sm text-[#dccbbb]">Read the series in order.</p><RelatedBookRail items={series} currentId={book.id} series onOpen={onOpen}/></>}
    </section>}
    {book.authorId && (!Array.isArray(other) || other.length>0) && <section className="detail-section" aria-label="Other books by this author">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3>Other Books by This Author</h3><button type="button" className="text-action" onClick={onAuthor}>View author <ChevronRight size={16}/></button></div>
      {other === "loading" ? <p role="status">Loading other books…</p> : other === "error" ? <p role="alert">Couldn't load other books. <button type="button" className="text-action" onClick={()=>retryAuthor(n=>n+1)}>Try again</button></p> : <RelatedBookRail items={other} currentId={book.id} onOpen={onOpen}/>}
    </section>}
  </>;
}

function currentMonthKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}
function ShelfPicker({ title, status, onChange, id }: { title: string; status?: ShelfStatus; onChange: (value: string) => void; id?: string }) {
  return <Select value={status || "remove"} onValueChange={onChange}><SelectTrigger id={id} className="shelf-picker" data-saved={Boolean(status)} aria-label={`My Shelf selection for ${title}`}><LibraryBig className="shelf-picker-icon" size={17} /><SelectValue>{status === "Finished" ? "Read" : status || "Add to My Shelf"}</SelectValue></SelectTrigger><SelectContent className="shelf-picker-menu" position="popper"><SelectItem value="Want to Read">Want to Read</SelectItem><SelectItem value="Reading">Reading</SelectItem><SelectItem value="Finished">Read</SelectItem><SelectItem value="remove">{status ? "Remove from My Shelf" : "Not on My Shelf"}</SelectItem></SelectContent></Select>;
}

// A public catalog link contains only the book ID, never reader/shelf details.
async function shareBook(book:{id:string;title?:string;author?:string}){
 const url=PUBLIC_APP_ORIGIN+"/?bookId="+encodeURIComponent(book.id);
 const title=book.title||"A book on The BLK Shelf";
 const text=book.title?`${book.title}${book.author?" by "+book.author:""} · The BLK Shelf`:"Find this book on The BLK Shelf";
 try{if(navigator.share){await navigator.share({title,text,url});return;}}catch(error){if(error instanceof Error&&error.name==="AbortError")return;}
 try{await navigator.clipboard.writeText(url);toast.success("Book link copied! Send it to your Krew.");}
 catch{window.prompt("Copy this book's public link:",url);}
}

function BookCard({ book, status, favorite, onOpen, onQuickSave, onStatusChange, rank }: {
  book: Book; status?: ShelfStatus; favorite?: boolean; onOpen: (book: Book) => void; onQuickSave: (book: Book) => void; onStatusChange: (book: Book, status: string) => void; rank?: number;
}) {
  const isFavorite = Boolean(favorite);
  return (
    <article className="book-card" onClick={() => onOpen(book)}>
      <button type="button" className={`save-button ${isFavorite ? "is-saved" : ""}`} aria-pressed={isFavorite} aria-label={isFavorite ? `Remove ${book.title} from Favorites` : `Add ${book.title} to Favorites`} onClick={(event) => { event.stopPropagation(); onQuickSave(book); }}>
        <Heart size={16} fill={isFavorite ? "currentColor" : "none"} />
      </button>
      {rank ? <span className="rank-badge">#{rank}</span> : null}
      <div className="cover-shell"><img src={book.cover} alt={`${book.title} cover`} loading="lazy" onError={(event) => { event.currentTarget.src = DEFAULT_COVER; }} /><button type="button" className="book-share-control" aria-label={`Share ${book.title}`} title="Share book" onClick={event=>{event.stopPropagation();void shareBook(book);}}><Share2 size={17} aria-hidden="true"/></button></div>
      <div className="book-copy"><p className="book-genre">{book.exclusive ? "BLK Shelf Exclusive" : book.genre}</p><h3><button type="button" className="book-title-open" data-book-open={book.id} style={{minHeight: 24}} aria-label={`${book.title} by ${book.author}, view book details`} onClick={event => { event.stopPropagation(); onOpen(book); }}>{book.title}</button></h3><p className="book-author">{book.author}</p></div>
      <div className="card-shelf-control" onClick={(event) => event.stopPropagation()}><ShelfPicker title={book.title} status={status} onChange={(value) => onStatusChange(book, value)} /></div>
    </article>
  );
}

function SectionHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: { label: string; onClick: () => void } }) {
  return <div className="section-heading"><div>{eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}<h2>{title}</h2></div>{action ? <button type="button" className="text-action" onClick={action.onClick}>{action.label} <ChevronRight size={16} /></button> : null}</div>;
}
function LoadingShelf() {
  return <div className="book-row" aria-label="Loading books">{[0, 1, 2, 3].map((item) => <div className="loading-book" key={item}><Skeleton className="loading-cover" /><Skeleton className="loading-line" /><Skeleton className="loading-line short" /></div>)}</div>;
}

function PasswordField({ label, value, onChange, disabled, autoComplete, placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoComplete: "new-password" | "current-password";
  placeholder: string;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  // Passwords start masked, and submitting hides them even if the reader revealed them.
  useEffect(() => { if (disabled) setShow(false); }, [disabled]);
  const visible = show && !disabled;
  const action = `${visible ? "Hide" : "Show"} ${label.toLowerCase()}`;
  return <div className="grid gap-[0.4rem]">
    <label htmlFor={id}><span>{label}</span></label>
    <div className="relative">
      <input id={id} type={visible ? "text" : "password"} disabled={disabled} value={value}
        onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete}
        autoCapitalize="none" spellCheck={false} placeholder={placeholder} style={{ paddingRight: "3.4rem" }} />
      <button type="button" disabled={disabled} aria-label={action} title={action} aria-controls={id}
        onClick={() => setShow((current) => !current)}
        className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#dccbbb] hover:text-[#f6efe6] focus-visible:ring-2 focus-visible:ring-[#d9a45f] disabled:opacity-50">
        {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
      </button>
    </div>
  </div>;
}

type ReaderAccessibilityPreferences = { text: string; contrast: boolean; motion: boolean; simple: boolean; links: boolean };
const DEFAULT_ACCESSIBILITY: ReaderAccessibilityPreferences = { text: "100", contrast: false, motion: false, simple: false, links: false };
const ACCESSIBILITY_KEY = "blk-shelf:accessibility:v1";
function AccessibilitySettings({compact=false}:{compact?:boolean}={}) {
  const [prefs, setPrefs] = useState<ReaderAccessibilityPreferences>(DEFAULT_ACCESSIBILITY);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(ACCESSIBILITY_KEY) || "{}");
      if (stored && typeof stored === "object") setPrefs({
        text: ["100", "112", "125", "150", "200"].includes(stored.text) ? stored.text : "100",
        contrast: stored.contrast === true, motion: stored.motion === true,
        simple: stored.simple === true, links: stored.links === true,
      });
    } catch { /* Preferences are optional; denied storage must not block the app. */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const root = document.documentElement;
    root.dataset.blkText = prefs.text;
    root.dataset.blkContrast = String(prefs.contrast);
    root.dataset.blkMotion = String(prefs.motion);
    root.dataset.blkSimple = String(prefs.simple);
    root.dataset.blkLinks = String(prefs.links);
    try { window.localStorage.setItem(ACCESSIBILITY_KEY, JSON.stringify(prefs)); } catch { /* Storage may be unavailable. */ }
  }, [loaded, prefs]);
  const toggles = [
    { key: "contrast", label: "Higher contrast" }, { key: "motion", label: "Reduce motion" },
    { key: "simple", label: "Simplified background" }, { key: "links", label: "Underline links" },
  ] as const;
  return <details className={compact?"blk-accessibility blk-accessibility-compact":"blk-accessibility"}>
    <summary id="accessibility-settings" aria-label="Accessibility settings" title="Accessibility settings">{compact?"Accessibility":"Accessibility settings"}</summary>
    <div className="blk-accessibility-panel">
      <p>Display preferences are saved on this device. Embedded pages may have their own display settings.</p>
      <label>Text size <select value={prefs.text} onChange={event => setPrefs(previous => ({...previous, text: event.target.value}))}>
        <option value="100">Default (100%)</option><option value="112">112.5%</option><option value="125">125%</option><option value="150">150%</option><option value="200">200%</option>
      </select></label>
      {toggles.map(({key,label}) => <label key={key}><input type="checkbox" checked={prefs[key]} onChange={event => setPrefs(previous => ({...previous, [key]: event.target.checked}))} />{label}</label>)}
      <button type="button" onClick={() => setPrefs({...DEFAULT_ACCESSIBILITY})}>Reset accessibility settings</button>
    </div>
  </details>;
}

export default function BlkShelfApp() {
  const { current, previous, path, visit, back } = useReadingTrail();
  const view = current.view;
  const selectedBook = current.book;
  const bookOpener = useRef<HTMLElement | null>(null);
  const backLabel = previous?.book ? "Book" : previous?.page?.title || (previous && screenNames[previous.view]);
  function setView(next: View) { visit({ view: next }); }
  function openReader(handle:string) { if(handlePattern.test(handle)) visit({view:"space",address:{handle}}); }
  const [books, setBooks] = useState<Book[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [featuredAuthorIds, setFeaturedAuthorIds] = useState<string[]>([]);
  const [rankings, setRankings] = useState<RawRanking[]>([]);
  const [rankingError, setRankingError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [activeVibe, setActiveVibe] = useState("");
  const [discoverModes, setDiscoverModes] = useState<Record<number, DiscoverMode>>({});
  const [shelf, setShelf] = useState<Record<string, ShelfStatus>>({});
  const [favorites, setFavorites] = useState<string[]>([]);
  const [authorPreferences, setAuthorPreferences] = useState<AuthorPreferences>({ authorIds: [], dismissedBookIds: [] });
  const [authorLoadError, setAuthorLoadError] = useState(false);
  const [authorBusy, setAuthorBusy] = useState(false);
  const authorSaving = useRef(false);
  const [pendingAuthorAction, setPendingAuthorAction] = useState<{ authorId: string; favorite: boolean } | null>(null);
  const shelfSaving = useRef(false);
  const [readerSession, setReaderSession] = useState<ReaderSession | null>(null);
  const [verifiedAuthorUserId, setVerifiedAuthorUserId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const confirmationReturn = useRef(false);
  const recoveryReturn = useRef(false);
  const authRestoring = useRef(true);
  const recoveryActive = useRef(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authPurpose, setAuthPurpose] = useState<"reader" | "author">("reader");
  const [authMode, setAuthMode] = useState<"login" | "signup" | "forgot" | "reset">("signup");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [recoverySession, setRecoverySession] = useState<ReaderSession | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [resendBusy, setResendBusy] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);
  const resendLock = useRef(false);
  const [pendingShelfAction, setPendingShelfAction] = useState<PendingShelfAction | null>(null);
  const [detail, setDetail] = useState<BookDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [socialLink, setSocialLink] = useState<{ url: string; label: string } | null>(null);
  const [manageBookId, setManageBookId] = useState<string | null>(null);
  const [reviewBookId, setReviewBookId] = useState<string | null>(null);
  const [profileRevision, setProfileRevision] = useState(0);
  const [contentRevision, setContentRevision] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const updateWatcher = useRef<ReturnType<typeof watchAppUpdates> | null>(null);
  const updateProtection = useRef<() => boolean>(() => true);
  const [availableRelease, setAvailableRelease] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  useEffect(() => {
    const edited = new Set<Element>();
    let lastInteraction = 0;
    const visible = (element: Element) => element.isConnected && !element.closest('[hidden],[aria-hidden="true"]') && element.getClientRects().length > 0;
    // Accordion controls keep their editors mounted. Closing a goal panel must
    // not make a previously edited form eligible for an automatic app reload.
    const activeEditor = (element: Element) => visible(element) || (
      element.isConnected && Boolean(element.closest(".ga-content-grid")) &&
      !element.closest('[hidden],[aria-hidden="true"]:not(.ga-content-grid)')
    );
    const markInteraction = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      lastInteraction = Date.now();
      if (event.type === "click" && target.closest(".ga-toggle")) return;
      // Only actual interactions with an editor block automatic updates. A
      // blank display-name form sitting on My Shelf is not an unsaved edit.
      const editor = target.closest('form, .ss-edit, .as-form, [contenteditable="true"]');
      if (editor && (event.type !== "click" || target.closest('button, [role="button"]'))) edited.add(editor);
      if (event.type === "change" || event.type === "input") {
        const field = target.closest('input, textarea, select, [contenteditable="true"]');
        if (field && !editor && !field.matches('input[type="search"]')) edited.add(field);
      }
    };
    for (const name of ["input","change","click","submit"]) document.addEventListener(name, markInteraction, true);
    const protectedEdit = () => {
      if (authRestoring.current || recoveryActive.current || shelfSaving.current || authorSaving.current || Array.from(document.querySelectorAll('[role="dialog"]')).some(visible)) return true;
      for (const form of edited) if (!form.isConnected) edited.delete(form);
      if ([...edited].some(activeEditor)) return true;
      return Array.from(document.querySelectorAll<HTMLIFrameElement>("[data-shelf-screen]:not([hidden]) .embedded-site-frame")).some(frame => {
        try { return Boolean(frame.contentDocument?.querySelector("form, textarea")); }
        catch { return true; }
      });
    };
    updateProtection.current = protectedEdit;
    const watcher = watchAppUpdates({
      canRefresh: () => !protectedEdit() && Date.now()-lastInteraction>10000,
      onAvailable: version => {
        // Give the indicator time to be seen, then keep the existing safe automatic update.
        if (version) lastInteraction = Date.now();
        setAvailableRelease(version);
      },
      onStatus: status => {
        setCheckingUpdate(status === "checking");
        if (status === "current") toast.success("You're on the latest BLK Shelf update.");
        if (status === "offline") toast.error("Connect to the internet to check for updates.");
        if (status === "unavailable") toast.error("Couldn't check for updates. Try again shortly.");
      },
      refreshContent: () => {
        setContentRevision((value) => value + 1);
        setProfileRevision((value) => value + 1);
        document.querySelectorAll<HTMLIFrameElement>("[data-shelf-screen]:not([hidden]) .embedded-site-frame").forEach((frame) => {
          try {
            if (!frame.contentWindow) return;
            const destination = new URL(frame.contentWindow.location.href);
            if (destination.origin !== window.location.origin) return;
            destination.searchParams.set("_refresh", String(Date.now()));
            frame.contentWindow.location.replace(destination.href);
          } catch { /* An iframe that is still loading will use fresh data on load. */ }
        });
      },
    });
    updateWatcher.current = watcher;
    return () => {
      watcher.stop();
      updateWatcher.current = null;
      for (const name of ["input","change","click","submit"]) document.removeEventListener(name, markInteraction, true);
    };
  }, []);

  function applyNewRelease() {
    if (authRestoring.current || recoveryActive.current || shelfSaving.current || authorSaving.current) {
      toast("Please finish saving or signing in before updating."); return;
    }
    if (updateProtection.current() && !window.confirm("Update now? Any unsaved changes on this screen will be lost.")) return;
    if (!updateWatcher.current?.applyUpdate()) toast("Connect to the internet and try Update again.");
  }

  useEffect(() => {
    if (!resendAvailableAt) return;
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000));
      setResendSeconds(remaining);
      if (!remaining) setResendAvailableAt(0);
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [resendAvailableAt]);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("space");
    const handle = new URLSearchParams(window.location.search).get("reader");
    if ((token !== null || handle !== null) && !window.history.state?.visit &&
        !/(?:^#|&)(?:access_token|refresh_token|error|error_code|error_description)=/.test(window.location.hash)) {
      visit({view:"space", address:token !== null ? {token} : {handle:handle!.toLowerCase()}});
      return;
    }
    if ((new URLSearchParams(window.location.search).get("draftNotifications") === "1" || new URLSearchParams(window.location.search).get("shelflingReminder") === "1") && !/(?:^#|&)(?:access_token|refresh_token|error|error_code|error_description)=/.test(window.location.hash)) { setView("profile"); setNotificationOpen(true); return; }
    const bookId = new URLSearchParams(window.location.search).get("bookId");
    if (bookId?.trim() && bookId.trim().length <= 160 && !window.history.state?.visit) {
      openEmbeddedPage("Book Spotlight", `/mirror/book.html?id=${encodeURIComponent(bookId.trim())}&source=app`);
    }
  }, []);

  useEffect(() => {
    let active = true;
    authRestoring.current = true;
    if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") recoveryReturn.current = true;
    if (/(?:^#|&)(?:access_token|refresh_token|error|error_code|error_description)=/.test(window.location.hash)) confirmationReturn.current = true;
    // Account storage is authoritative; never overwrite it with another device's cache.
    restoreReaderSession().then(async (session) => {
      if (!active) return;
      if (session?.recovery) {
        recoveryActive.current = true;
        confirmationReturn.current = false;
        recoveryReturn.current = false;
        setReaderSession(null);
        setShelf({});
        setFavorites([]);
        setPendingShelfAction(null);
        setPendingAuthorAction(null);
        setRecoverySession(session);
        setAuthEmail(session.user.email || "");
        setAuthPassword("");
        setAuthConfirmPassword("");
        setAuthError("");
        setAuthNotice("");
        setAuthMode("reset");
        setAuthReady(true);
        setAuthDialogOpen(true);
        setView("profile");
        return;
      }
      setReaderSession(session);
      setAuthReady(true);
      if (confirmationReturn.current) {
        confirmationReturn.current = false;
        setAuthDialogOpen(false);
        setAuthPassword("");
        setView("profile");
        if (session) toast.success("You're signed in. Your reader account is ready.");
      }
      if (session) {
        try {
          const syncedShelf = await shelfRequest(session, "GET");
          if (active) applyShelfData(syncedShelf);
        } catch {
          if (active) toast.error("Your account is connected, but your shelf couldn't sync yet.");
        }
      }
    }).catch(error => {
      if (!active) return;
      const message = error instanceof Error ? error.message : "We couldn't check your account. Please try again.";
      if (confirmationReturn.current) {
        confirmationReturn.current = false;
        setAuthMode(recoveryReturn.current ? "forgot" : "login");
        recoveryReturn.current = false;
        setAuthError(message);
        setAuthDialogOpen(true);
        setView("profile");
      } else toast.error(message);
    }).finally(() => {
      if (active) { authRestoring.current = false; setAuthReady(true); }
    });
    return () => { active = false; };
  }, [contentRevision]);
  useEffect(() => {
    let active = true;
    if (!readerSession) { setAuthorPreferences({ authorIds: [], dismissedBookIds: [] }); setAuthorLoadError(false); return; }
    readerApi<AuthorPreferences>("/api/author-favorites", readerSession).then((data) => {
      if (active) { setAuthorPreferences(data); setAuthorLoadError(false); }
    }).catch(() => { if (active) setAuthorLoadError(true); });
    return () => { active = false; };
  }, [readerSession, contentRevision]);
  useEffect(() => {
    let active = true;
    async function loadShelf() {
      try {
        const [bookRows, authorRows, featuredRows, rankingRows] = await Promise.all([
          fetchPaged<RawBook>("public_library_books?select=*&order=Book_ID.asc", Infinity),
          fetchPaged<RawAuthor>("public_authors?select=*&APPROVAL=eq.Approved", 4),
          fetchPaged<RawFeatured>("public_featured_authors?select=*", 2),
          latestRankings().catch(() => null),
        ]);
        if (!active) return;
        setBooks(bookRows.map(toBook).filter((book) => book.id));
        setLoadError(false);
        setAuthors(authorRows.map((row) => ({ id: row.AUTHOR_ID ?? "", name: row.AUTHOR_NAME || "Independent Author", genres: list(row.GENRES), image: authorUrl(row.AUTHORIMAGEPATH) })).filter((author) => author.id));
        const currentMonth = currentMonthKey();
        setFeaturedAuthorIds(featuredRows.filter((row) => row.Month_Key === currentMonth).map((row) => row.Author_ID || "").filter(Boolean));
        setRankingError(rankingRows === null);
        setRankings(rankingRows ?? []);
      } catch { if (active) setLoadError(true); }
      finally { if (active) setLoading(false); }
    }
    loadShelf(); return () => { active = false; };
  }, [contentRevision]);
  useEffect(() => {
    function sendFavorites(target: Window | null = null) {
      const payload = { type: "blk-shelf-favorites-state", favorites, shelf, authorFavorites: authorPreferences.authorIds };
      if (target) target.postMessage(payload, window.location.origin);
      else document.querySelectorAll<HTMLIFrameElement>(".embedded-site-frame").forEach((frame) => frame.contentWindow?.postMessage(payload, window.location.origin));
    }
    function handleMirrorMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || !event.data || typeof event.data !== "object") return;
      const frame = Array.from(document.querySelectorAll<HTMLIFrameElement>(".embedded-site-frame")).find((frame) => frame.contentWindow === event.source);
      if (!frame || (frame.closest("[hidden]") && event.data.type !== "blk-shelf-favorites-ready")) return;
      if (event.data.type === "blk-shelf-open-reader") {
        if(typeof event.data.handle==="string") openReader(event.data.handle); return;
      }
      if (event.data.type === "blk-shelf-external-link") {
        const url = externalUrl(event.data.url);
        if (url) setSocialLink({ url, label: String(event.data.label || "social profile").slice(0, 60) });
        return;
      }
      if (event.data.type === "blk-shelf-favorites-ready") {
        sendFavorites(frame.contentWindow);
        return;
      }
      if (event.data.type === "blk-shelf-toggle-author") {
        const authorId = typeof event.data.authorId === "string" ? event.data.authorId.trim() : "";
        if (authorId && authorId.length <= 160) void persistAuthorFavorite(authorId, !authorPreferences.authorIds.includes(authorId));
        return;
      }
      if (!["blk-shelf-toggle-favorite", "blk-shelf-status", "blk-shelf-manage-book", "blk-shelf-open-reviews", "blk-shelf-share-book"].includes(event.data.type)) return;
      const bookId = typeof event.data.bookId === "string" ? event.data.bookId.trim() : "";
      if (!bookId || bookId.length > 160) return;
      if (event.data.type === "blk-shelf-share-book") {void shareBook(books.find(book=>book.id===bookId)||{id:bookId});return;}
      if (event.data.type === "blk-shelf-open-reviews") { setReviewBookId(bookId); return; }
      if (event.data.type === "blk-shelf-manage-book") { setManageBookId(bookId); return; }
      if (event.data.type === "blk-shelf-toggle-favorite") void persistShelfAction({ bookId, favorite: !favorites.includes(bookId) });
      else if (["Want to Read", "Reading", "Finished", "remove"].includes(event.data.status)) void persistShelfAction({ bookId, status: event.data.status === "remove" ? null : event.data.status });
    }
    window.addEventListener("message", handleMirrorMessage);
    sendFavorites();
    return () => window.removeEventListener("message", handleMirrorMessage);
  }, [shelf, favorites, readerSession, authorPreferences, books]);

  const featuredAuthors = useMemo(() => {
    const byId = new Map(authors.map((author) => [author.id, author]));
    return featuredAuthorIds.map((id) => byId.get(id)).filter(Boolean).slice(0, 4) as Author[];
  }, [authors, featuredAuthorIds]);
  const rankedBooks = useMemo(() => matchRankings(rankings, books), [books, rankings]);
  const freshBooks = useMemo(() => [...books].filter((book) => dateValue(book.releaseDate)).sort((a, b) => Math.abs((dateValue(a.releaseDate)?.getTime() || 0) - Date.now()) - Math.abs((dateValue(b.releaseDate)?.getTime() || 0) - Date.now())).slice(0, 12), [books]);
  const exclusiveBooks = useMemo(() => books.filter(book => book.exclusive), [books]);
  const searchResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return books.filter((book) => {
      const haystack = [book.title, book.author, book.genre, book.subGenres.join(" "), book.vibes.join(" "), book.representation].join(" ").toLowerCase();
      return (!needle || haystack.includes(needle)) && (!activeVibe || book.vibes.includes(activeVibe));
    });
  }, [books, query, activeVibe]);
  const shelfBooks = useMemo(() => books.filter((book) => shelf[book.id]), [books, shelf]);
  const authorReleases = useMemo(() => upcomingAuthorBooks(books, authorPreferences.authorIds, shelf, authorPreferences.dismissedBookIds), [books, authorPreferences, shelf]);
  const shelfCounts = useMemo(() => ["Want to Read", "Reading", "Finished", "Favorites"].map((status) => ({ status: status as ShelfStatus, count: status === "Favorites" ? favorites.length : Object.values(shelf).filter((value) => value === status).length })), [shelf, favorites]);
  function applyShelfData(data: ShelfData) { setShelf(data.shelf); setFavorites(data.favorites); }
  function openDiscover(mode: DiscoverMode = "all") { visit({ view: "discover", discoverMode: mode }); }

  function openAuth(mode: "login" | "signup" = "signup", action: PendingShelfAction | null = null, purpose: "reader" | "author" = "reader") {
    setAuthPurpose(purpose);
    setAuthMode(mode);
    setPendingShelfAction(action);
    setPendingAuthorAction(null);
    setAuthError("");
    setAuthNotice("");
    setAuthDialogOpen(true);
  }

  async function persistAuthorFavorite(authorId: string, favorite: boolean, session = readerSession) {
    if (!session) { openAuth("login"); setPendingAuthorAction({ authorId, favorite }); return; }
    if (authorSaving.current) return;
    authorSaving.current = true; setAuthorBusy(true);
    try {
      const data = await readerApi<AuthorPreferences>("/api/author-favorites", session, "PUT", { authorId, favorite });
      setAuthorPreferences(data); setAuthorLoadError(false);
      window.dispatchEvent(new Event("blk-notifications-changed"));
      toast.success(favorite ? "Author favorited. Upcoming books will appear in My Shelf." : "Author removed from Favorites");
    } catch (error) { toast.error(error instanceof Error ? error.message : "This author couldn't be saved."); }
    finally { authorSaving.current = false; setAuthorBusy(false); }
  }

  async function dismissRelease(bookId: string) {
    if (!readerSession || authorSaving.current) return;
    authorSaving.current = true; setAuthorBusy(true);
    try { setAuthorPreferences(await readerApi<AuthorPreferences>("/api/author-favorites", readerSession, "POST", { bookId })); window.dispatchEvent(new Event("blk-notifications-changed")); }
    catch (error) { toast.error(error instanceof Error ? error.message : "This update couldn't be dismissed."); }
    finally { authorSaving.current = false; setAuthorBusy(false); }
  }

  function authorHeart(authorId: string, name: string, iconOnly = false) {
    const saved = authorPreferences.authorIds.includes(authorId);
    return <button type="button" className={`author-heart ${iconOnly ? "author-heart-icon" : ""} ${saved ? "is-saved" : ""}`} disabled={authorBusy} aria-pressed={saved} aria-label={`${saved ? "Unfavorite" : "Favorite"} ${name}`} onClick={() => void persistAuthorFavorite(authorId, !saved)}><Heart size={iconOnly ? 16 : 18} fill={saved ? "currentColor" : "none"} />{iconOnly ? null : saved ? "Author favorited" : "Favorite author"}</button>;
  }

  async function persistShelfAction(action: PendingShelfAction, session = readerSession) {
    if (!session) {
      openAuth("signup", action);
      return;
    }

    if (shelfSaving.current) { toast("Please wait for your book to finish saving."); return; }
    shelfSaving.current = true;

    try {
      const synced = action.status !== null
        ? await shelfRequest(session, "PUT", action)
        : await shelfRequest(session, "DELETE", undefined, action.bookId);
      applyShelfData(synced);
      window.dispatchEvent(new Event("blk-notifications-changed"));
      toast.success(action.favorite !== undefined ? action.favorite ? "Added to Favorites" : "Removed from Favorites" : action.status ? `Marked as ${action.status === "Finished" ? "Read" : action.status}` : "Removed from My Shelf");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Your shelf couldn't be updated.");
    } finally { shelfSaving.current = false; }
  }

  async function finishSignIn(session: ReaderSession) {
    setReaderSession(session);
    setAuthReady(true);
    const action = pendingShelfAction;
    const authorAction = pendingAuthorAction;
    setPendingAuthorAction(null);
    setPendingShelfAction(null);
    setAuthDialogOpen(false);
    setAuthPassword("");
    try {
      applyShelfData(await shelfRequest(session, "GET"));
    } catch {
      toast.error("You're logged in, but your shelf couldn't sync yet. Try reopening My Shelf.");
      return;
    }
    if (authorAction) await persistAuthorFavorite(authorAction.authorId, authorAction.favorite, session);
    else if (action) await persistShelfAction(action, session);
    else toast.success("You're logged in. Your shelf is synced.");
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authBusy || resendLock.current) return;
    setAuthError("");
    setAuthNotice("");
    if (authMode === "signup" && !authName.trim()) { setAuthError("Enter your name."); return; }
    if (authMode !== "reset" && !authEmail.includes("@")) { setAuthError("Enter a valid email address."); return; }
    if (authMode === "forgot" && Date.now() < resendAvailableAt) return;
    if (authMode !== "forgot" && authPassword.length < 8) { setAuthError("Your password needs at least 8 characters."); return; }

    if (authMode === "reset" && authPassword !== authConfirmPassword) { setAuthError("Your passwords don’t match."); return; }
    setAuthBusy(true);
    try {
      if (authMode === "forgot") {
        await requestReaderPasswordReset(authEmail, PUBLIC_APP_ORIGIN);
        startResendCooldown();
        setAuthNotice("If an account exists for that email, a password reset link will be sent. Check your inbox and spam folder.");
      } else if (authMode === "reset") {
        if (!recoverySession) throw new Error("Request a new password reset link.");
        await resetReaderPassword(recoverySession, authPassword);
        setRecoverySession(null);
        recoveryActive.current = false;
        setAuthPassword("");
        setAuthConfirmPassword("");
        setAuthMode("login");
        setAuthNotice("Password updated. Log in with your new password.");
      } else if (authMode === "signup") {
        const session = await createReaderAccount(authName, authEmail.trim(), authPassword, PUBLIC_APP_ORIGIN);
        if (!session) {
          setAuthNotice("Check your inbox or spam folder. Open the latest confirmation link to finish signing in.");
          startResendCooldown();
          setAuthMode("login");
          setAuthPassword("");
          return;
        }
        await finishSignIn(session);
      } else {
        await finishSignIn(await signInReader(authEmail.trim(), authPassword));
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "We couldn't log you in.");
    } finally {
      setAuthBusy(false);
    }
  }

  function cancelRecovery() {
    if (recoverySession) void discardReaderRecovery(recoverySession);
    setRecoverySession(null);
    recoveryActive.current = false;
    setAuthMode("forgot");
    setAuthPassword("");
    setAuthConfirmPassword("");
    setAuthError("");
    setAuthNotice("");
  }

  function startResendCooldown() {
    setResendSeconds(60);
    setResendAvailableAt(Date.now() + 60_000);
  }

  async function resendConfirmation() {
    if (authBusy || resendLock.current || Date.now() < resendAvailableAt) return;
    resendLock.current = true;
    setResendBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      await resendReaderConfirmation(authEmail, PUBLIC_APP_ORIGIN);
      startResendCooldown();
      setAuthNotice("Confirmation email requested. Check your inbox and spam folder, then open the latest link to finish signing in.");
      toast.success("Confirmation email requested. Check your inbox and spam folder.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "We couldn't resend your confirmation email. Please try again.";
      setAuthError(message);
      toast.error(message);
    } finally {
      resendLock.current = false;
      setResendBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthPurpose("reader");
    await disconnectDraftDevice(readerSession);
    await signOutReader(readerSession);
    setVerifiedAuthorUserId(null);
    setReaderSession(null);
    setShelf({});
    setFavorites([]);
    setAuthorPreferences({ authorIds: [], dismissedBookIds: [] });
    setPendingAuthorAction(null);
    window.localStorage.removeItem(SHELF_KEY);
    toast("You're logged out.");
  }

  function quickSave(book: Book) {
    void persistShelfAction({ bookId: book.id, favorite: !favorites.includes(book.id) });
  }
  function updateShelfStatus(book: Book, value: string) {
    void persistShelfAction({ bookId: book.id, status: value === "remove" ? null : value as ShelfStatus });
  }
  function openBook(book: Book) {
    const active = document.activeElement;
    const bookButton = Array.from(document.querySelectorAll<HTMLElement>("[data-shelf-screen]:not([hidden]) [data-book-open]")).find(element => element.dataset.bookOpen === book.id);
    bookOpener.current = active instanceof HTMLElement && active.dataset.bookOpen === book.id ? active : bookButton ?? (active instanceof HTMLElement && active !== document.body ? active : null);
    try {
      const key = `tracked_book_click_${book.id}`;
      const last = Number(window.sessionStorage.getItem(key) || 0);
      if (Date.now() - last > 30 * 60 * 1000) {
        window.sessionStorage.setItem(key, String(Date.now()));
        void fetch("https://script.google.com/macros/s/AKfycbym5D02u8oDcYYchQ40wWQLSGrx1FTuqJcjElJnf7AaD7c3CyQS3C2Xy5qMQjxby6v1hQ/exec", {
          method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "track-click", bookId: book.id, source: "app" }),
        }).then(response => { if (!response.ok) window.sessionStorage.removeItem(key); })
          .catch(() => window.sessionStorage.removeItem(key));
      }
    } catch { /* Tracking must not block the reader. */ }
    visit({ view, book });
  }
  useEffect(() => {
    if (!selectedBook || detail?.id === selectedBook.id) return;
    let active = true;
    const book = selectedBook;
    setDetail(null);
    setDetailLoading(true);
    fetchPaged<RawBook>(`public_books?select=*&Book_ID=eq.${encodeURIComponent(book.id)}&Is_Live=eq.Yes&limit=1`, 1)
      .then(rows => { if (active) setDetail(rows[0] ? toDetail(rows[0]) : { ...book, description: "", links: [] }); })
      .catch(() => { if (active) setDetail({ ...book, description: "", links: [] }); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selectedBook]);
  function openVibe(vibe: string) { setActiveVibe(vibe); setQuery(""); setView("search"); }
  function openEmbeddedPage(title: string, url: string) {
    visit({ view: "webpage", page: { title, url } });
  }
  function renderBookRow(items: Book[]) {
    if (loading) return <LoadingShelf />;
    return <div className="book-row">{items.map(book => <BookCard key={book.id} book={book} status={shelf[book.id]} favorite={favorites.includes(book.id)} onStatusChange={updateShelfStatus} onOpen={openBook} onQuickSave={quickSave} />)}</div>;
  }

  function renderTrending(full: boolean) {
    if (loading) return <LoadingShelf />;
    if (rankingError || loadError) return <p role="status">Trending couldn't load. <button type="button" className="embedded-back" onClick={() => setContentRevision(value => value + 1)}>Try again</button></p>;
    if (!rankedBooks.length) return <p role="status">No weekly rankings are available yet.</p>;
    const items = full ? rankedBooks : rankedBooks.slice(0, 10);
    return <div className={full ? "book-grid" : "book-row"}>
      {items.map(({ book, rank }) => <BookCard key={book.id} book={book} rank={rank}
        status={shelf[book.id]} favorite={favorites.includes(book.id)} onStatusChange={updateShelfStatus}
        onOpen={openBook} onQuickSave={quickSave} />)}
    </div>;
  }

  function trendingScreen() {
    return <section className="screen-section" aria-label="Trending now">
      <div className="screen-intro">
        <p className="eyebrow">Weekly rankings</p>
        <h1>Trending now</h1>
      </div>
      {renderTrending(true)}
    </section>;
  }

  function homeScreen() {
    return <>
      <section className="discovery-hero" aria-label="Find your next read">
        <div className="hero-actions">
          <button type="button" className="hero-search" onClick={() => { setView("search"); requestAnimationFrame(() => searchRef.current?.focus({preventScroll: true})); }}><Search size={19} /><span>Search by title, author, genre, or vibe</span></button>
          <button type="button" className="discover-more-button" onClick={() => openDiscover()}><Sparkles size={18} /> Discover More</button>
        </div>
        <div className="hero-stats"><span><strong>{books.length || "—"}</strong> books on the shelf</span><span><strong>{authors.length || "—"}</strong> Black indie authors</span></div>
      </section>
      <section className="content-section first-section home-trending">
        <SectionHeading eyebrow="Weekly rankings" title="Trending now" action={{ label: "See all", onClick: () => setView("trending") }} />
        {renderTrending(false)}
      </section>
      <section className="content-section vibe-section">
        <SectionHeading eyebrow="Browse by vibe" title="What are you in the mood for?" />
        <div className="vibe-grid">{CORE_VIBES.map((vibe, index) => <button type="button" className={`vibe-card vibe-${index + 1}`} key={vibe} onClick={() => openVibe(vibe)}><span>{vibe}</span><ChevronRight size={18} /></button>)}</div>
      </section>
      <section className="content-section">
        <SectionHeading eyebrow="New & upcoming" title="Fresh from the shelf" action={{ label: "Discover", onClick: () => openDiscover() }} />
        {renderBookRow(freshBooks)}
      </section>
      <section className="content-section" aria-label="BLK Shelf Exclusives">
        <SectionHeading eyebrow="Direct from the authors" title="BLK Shelf Exclusives" action={{ label: "See all", onClick: () => openDiscover("exclusives") }} />
        <p style={{marginBottom:12}}>Available only on the authors’ websites.</p>
        {loading ? <LoadingShelf /> : loadError ? <p role="status">Exclusives couldn’t load. <button type="button" className="embedded-back" onClick={() => setContentRevision(value => value + 1)}>Try again</button></p> : exclusiveBooks.length ? renderBookRow(exclusiveBooks) : <p role="status">No BLK Shelf Exclusives are available yet.</p>}
      </section>
      <section className="content-section author-section">
        <SectionHeading eyebrow="Featured authors" title="Meet the writers behind the stories" />
        <div className="author-row">{loading ? [0, 1, 2, 3].map((item) => <Skeleton className="author-skeleton" key={item} />) : featuredAuthors.map((author) => <div className="author-card-with-heart" key={author.id}><button type="button" className="author-card" onClick={() => openEmbeddedPage(author.name, `/mirror/author.html?id=${encodeURIComponent(author.id)}&source=app`)}><img src={author.image} alt={author.name} loading="lazy" onError={(event) => { event.currentTarget.src = DEFAULT_AUTHOR; }} /><div><h3>{author.name}</h3><p>{author.genres.slice(0, 2).join(" • ") || "Featured author"}</p></div></button>{authorHeart(author.id, author.name, true)}</div>)}</div>
      </section>
      <HomeWebsiteFooter />
    </>;
  }

  function discoverScreen(id: number, initialMode: DiscoverMode = "all") {
    const discoverMode = discoverModes[id] ?? initialMode;
    function setDiscoverMode(mode: DiscoverMode) {
      setDiscoverModes(modes => ({ ...modes, [id]: mode }));
    }
    const labels: Record<DiscoverMode, string> = { all: "All books", trending: "Trending", new: "New releases", upcoming: "Upcoming", exclusives: "BLK Shelf Exclusives" };
    const ranking: Record<DiscoverMode, string> = { all: "", trending: "trending", new: "new-releases", upcoming: "upcoming-releases", exclusives: "exclusives" };
    const url = `/mirror/library.html?view=discover${ranking[discoverMode] ? `&ranking=${ranking[discoverMode]}` : ""}`;
    return <section className="discover-library-screen">
      <div className="filter-chips discover-quick-filters" role="group" aria-label="Discovery shortcuts">{(Object.keys(labels) as DiscoverMode[]).map((mode) => <button type="button" key={mode} className={discoverMode === mode ? "active" : ""} aria-pressed={discoverMode === mode} onClick={() => setDiscoverMode(mode)}>{labels[mode]}</button>)}</div>
      {embeddedScreen("Discover More", url, "home")}
    </section>;
  }

  function searchScreen() {
    return <section className="screen-section search-screen">
      <div className="search-title-row"><div><p className="eyebrow">Search the shelf</p><h1>What do you want to feel?</h1></div>{activeVibe ? <button type="button" className="clear-vibe" onClick={() => setActiveVibe("")}>Clear vibe <X size={14} /></button> : null}</div>
      <label className="search-field"><Search size={20} /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, author, genre, vibe…" aria-label="Search books" />{query ? <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={18} /></button> : null}</label>
      <div className="vibe-scroll" aria-label="Vibe filters">{CORE_VIBES.map((vibe) => <button type="button" key={vibe} className={activeVibe === vibe ? "active" : ""} onClick={() => setActiveVibe(activeVibe === vibe ? "" : vibe)}>{vibe}</button>)}</div>
      <p className="result-count">{loading ? "Searching the shelf…" : `${searchResults.length.toLocaleString()} matches`}</p>
      {!loading && searchResults.length === 0 ? <div className="empty-state"><BookOpen size={30} /><h2>No books matched that search.</h2><p>Try a title, author name, genre, or another vibe.</p></div> : <div className="book-grid">{searchResults.slice(0, 100).map((book) => <BookCard key={book.id} book={book} status={shelf[book.id]} favorite={favorites.includes(book.id)} onStatusChange={updateShelfStatus} onOpen={openBook} onQuickSave={quickSave} />)}</div>}
    </section>;
  }

  function shelfScreen() {
    return <section className="screen-section">
      <div className="screen-intro"><p className="eyebrow">Reading List</p><h1>Your reading stays with you.</h1><p>Save what caught your eye, then move it as you read.</p></div>
      {!readerSession ? <div className="shelf-sync-card"><LockKeyhole size={22} /><div><strong>Log in to keep your shelf</strong><p>Your saved books and Favorites will follow you across every device.</p></div><button type="button" onClick={() => openAuth("signup")}>Create account</button></div> : null}
      <div className="shelf-summary">{shelfCounts.map(({ status, count }) => <div key={status}><strong>{count}</strong><span>{status === "Finished" ? "Read" : status}</span></div>)}</div>
      {readerSession ? <section className="author-updates" aria-label="Updates from favorite authors">
        <details className="author-updates-disclosure">
          <summary className="author-updates-summary">
            <span className="author-updates-heading"><span className="eyebrow">Upcoming releases</span><span className="author-updates-title">New from your authors</span><span className="author-updates-count">{authorLoadError ? "Updates unavailable" : authorReleases.length ? `${authorReleases.length} upcoming ${authorReleases.length === 1 ? "release" : "releases"}` : authorPreferences.authorIds.length ? "You're caught up" : "No favorite authors yet"}</span></span>
            <span className="author-updates-toggle"><span className="author-updates-view">View</span><span className="author-updates-hide">Hide</span><ChevronDown size={18} aria-hidden="true" /></span>
          </summary>
          <div className="author-updates-content">
        {authorLoadError ? <p role="status">Your author updates couldn't load. <button type="button" className="author-heart" onClick={() => setContentRevision((value) => value + 1)}>Try again</button></p> : authorReleases.length ? <div className="release-notice-grid">{authorReleases.map((book) => <article className="release-notice" key={book.id}>
          <button type="button" className="release-cover" onClick={() => openBook(book)} aria-label={`Open ${book.title}`}><img src={book.cover} alt="" onError={(event) => { event.currentTarget.src = DEFAULT_COVER; }} /></button>
          <div className="release-notice-copy"><p className="eyebrow">Upcoming · {dateLabel(book.releaseDate)}</p><button type="button" className="release-title" onClick={() => openBook(book)}>{book.title}</button><p>by {book.author}</p><div className="release-actions"><button type="button" className="author-heart" onClick={() => updateShelfStatus(book, "Want to Read")}><LibraryBig size={16} />Add to Want to Read</button><button type="button" className="author-heart" onClick={()=>void shareBook(book)}><Share2 size={16}/>Share book</button><button type="button" className="release-dismiss" disabled={authorBusy} onClick={() => void dismissRelease(book.id)}>Dismiss</button></div></div>
        </article>)}</div> : <p className="author-updates-empty">{authorPreferences.authorIds.length ? "You're caught up. Upcoming books will appear here as they're added to The BLK Shelf." : "Heart an author to see their upcoming books here. You choose which ones go on your shelf."}</p>}
        <div className="favorite-authors-list">{authorPreferences.authorIds.map((id) => { const author = authors.find((item) => item.id === id); return <div className="favorite-author-item" key={id}><button type="button" onClick={() => openEmbeddedPage(author?.name || "Favorite author", `/mirror/author.html?id=${encodeURIComponent(id)}&source=app`)}>{author?.name || "Favorite author"}</button>{authorHeart(id, author?.name || "this author")}</div>; })}</div>
        {!authorPreferences.authorIds.length ? <button type="button" className="author-heart" onClick={() => setView("authors")}>Find authors</button> : null}
          </div>
        </details>
      </section> : null}
      <ReadingBookshelf key={readerSession?.user.id||"guest"} session={readerSession}
        groups={shelfSections.map(section=>({section,books:shelfBooks.filter(book=>section==="Favorites"?favorites.includes(book.id):shelf[book.id]===section)}))}
        onBook={book=>{const item=books.find(b=>b.id===book.id);if(item)openBook(item);}}
        onShareBook={book=>void shareBook(book)}
        onDiscover={()=>openDiscover()}
        onGoals={()=>setView("profile")}
        ordinary={shelfBooks.length ? <div className="shelf-groups">{shelfCounts.map(({ status, count }) => count ? <section key={status}><SectionHeading title={status === "Finished" ? "Read" : status} /><div className="book-row">{shelfBooks.filter((book) => status === "Favorites" ? favorites.includes(book.id) : shelf[book.id] === status).map((book) => <BookCard key={book.id} book={book} status={shelf[book.id]} favorite={favorites.includes(book.id)} onStatusChange={updateShelfStatus} onOpen={openBook} onQuickSave={quickSave} />)}</div></section> : null)}</div> : <div className="empty-state shelf-empty"><LibraryBig size={34} /><h2>Your shelf is waiting.</h2><p>Favorite a book or choose a reading status to save it here.</p><button type="button" className="primary-button" onClick={() => openDiscover()}>Discover books</button></div>}/>
    </section>;
  }

  const spaceCatalog = {
    books, authors, saved:shelf,
    onBook:(id:string) => {
      const item = books.find(b=>b.id===id);
      if (item) openBook(item);
    },
    onAuthor:(id:string) => openEmbeddedPage(authors.find(a=>a.id===id)?.name||"Author",`/mirror/author.html?id=${encodeURIComponent(id)}&source=app`),
    want:(id:string) => { void persistShelfAction({bookId:id,status:"Want to Read"}); },
  };

  function profileScreen(active: boolean) {
    return <section className="screen-section profile-screen">
      <ProfileSearch session={readerSession} open={openReader}/>
      {!readerSession&&authReady ? <section className="as-account" aria-label="Author account access"><button type="button" className="as-outline" onClick={()=>openAuth("login",null,"author")}><LockKeyhole size={16}/> Connect approved author account</button><small>Already an approved author? Sign in or create a secure login to verify your author record. No public reader profile is needed.</small></section> : null}
      {readerSession ? <MySpace key={"reader-space:"+readerSession.user.id} session={readerSession} catalog={spaceCatalog} openReader={openReader} offerReaderProfile={active&&verifiedAuthorUserId===readerSession.user.id&&!authDialogOpen}/> :
        <div className="profile-hero"><img src={LOGO} alt="The BLK Shelf seal" /><p className="eyebrow">The BLK Shelf</p><h1>My Shelf</h1><p>Sign in to design a reader profile, pick your Top 5 and share a song.</p></div>}
      {readerSession ? <AuthorAccount key={"author-account:"+readerSession.user.id} session={readerSession} authors={authors} startLinking={authPurpose==="author"} onVerifiedAuthorChange={verified=>setVerifiedAuthorUserId(verified?readerSession.user.id:null)} openAuthor={(id,name)=>openEmbeddedPage(name, `/mirror/author.html?id=${encodeURIComponent(id)}&source=app`)} /> : null}
      <div className="reader-account-card">
        {!authReady ? <><div className="account-icon"><LoaderCircle size={23} className="spin" /></div><div className="account-copy"><strong>Checking your account…</strong><p>Getting your shelf ready.</p></div></> : readerSession ? <><div className="account-avatar">{readerDisplayName(readerSession).charAt(0).toUpperCase()}</div><div className="account-copy"><span>Your account</span><strong>{readerDisplayName(readerSession)}</strong><p>{readerSession.user.email}</p></div><button type="button" className="account-quiet-button" onClick={() => void handleSignOut()}><LogOut size={16} /> Log out</button></> : <><div className="account-icon"><Star size={23} /></div><div className="account-copy"><span>Reader account</span><strong>Save your next favorite</strong><p>Build a shelf that follows you everywhere.</p></div><div className="account-actions"><button type="button" className="primary-button" onClick={() => openAuth("signup")}><UserRound size={16} /> Create account</button><button type="button" className="account-quiet-button" onClick={() => openAuth("login")}><LogIn size={16} /> Log in</button></div></>}
      </div>
      {readerSession && <ShelflingReminder key={"shelfling-reminder:"+readerSession.user.id} session={readerSession}/>}

      {readerSession ? <ReaderProfile key={"reader-settings:"+readerSession.user.id} session={readerSession} books={books} refreshKey={profileRevision} onReview={setReviewBookId} /> : null}
      <div className="profile-links">
        <button type="button" onClick={() => openEmbeddedPage("The BLK Shelf", "/mirror/index.html")}><span><strong>Full site</strong><small>Visit The BLK Shelf website</small></span><ChevronRight size={18} /></button>
        <button type="button" onClick={() => openEmbeddedPage("About The BLK Shelf", "/mirror/about.html")}><span><strong>About The BLK Shelf</strong><small>Our mission and founding team</small></span><ChevronRight size={18} /></button>
        <button type="button" onClick={() => openEmbeddedPage("Reader & author help", "/mirror/faq.html")}><span><strong>Reader & author help</strong><small>Questions, submissions, and guidelines</small></span><ChevronRight size={18} /></button>
        <button type="button" onClick={() => openEmbeddedPage("Submit an author profile", "/mirror/submit-author.html")}><span><strong>Submit an author profile</strong><small>Join the shelf as a Black indie author</small></span><ChevronRight size={18} /></button>
        <button type="button" onClick={() => openEmbeddedPage("Share a bookish event", "/mirror/submit-event.html")}><span><strong>Share a bookish event</strong><small>Signings, festivals, panels, and meetups</small></span><ChevronRight size={18} /></button>
      </div>
      <p className="profile-note">Powered by Black authors. Built for readers, authors, and the culture.</p>
    </section>;
  }

  function closeReviewDialog() {
    document.querySelectorAll<HTMLIFrameElement>(".embedded-site-frame").forEach((frame) => frame.contentWindow?.postMessage({ type: "blk-shelf-reviews-updated", bookId: reviewBookId }, window.location.origin));
    setReviewBookId(null);
    setProfileRevision((value) => value + 1);
  }

  function embeddedScreen(title: string, url: string, returnView?: View, onFrameDocument?: (doc: Document) => void) {
    return <section className="embedded-screen">
      <iframe key={url} className="embedded-site-frame" src={url} title={title} sandbox="allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="strict-origin-when-cross-origin" onLoad={(event) => {
        const document = event.currentTarget.contentDocument;
        if (!document?.documentElement) return;
        connectReaderLinks(document, openEmbeddedPage, back);
        onFrameDocument?.(document);
      }} />
    </section>;
  }

  const navItems: { id: View; label: string; icon: typeof Home }[] = [
    { id: "home", label: "Home", icon: Home },
    { id: "authors", label: "Authors", icon: UsersRound },
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "randomizer", label: "Randomizer", icon: Dices },
    { id: "shelf", label: "Reading List", icon: LibraryBig },
    { id: "profile", label: "My Shelf", icon: UserRound },
  ];
  const activeDetail: BookDetail | null = selectedBook ? (detail?.id === selectedBook.id ? detail : { ...selectedBook, description: "", links: [] }) : null;
  // Keep the underlying DOM (including iframe state) through detail visits.
  // Bound retained frames on longer reading trails.
  const screens = path.filter(item => !item.book).slice(-6);
  const visible = screens[screens.length - 1];
  function showScreen(item: Visit) {
    switch (item.view) {
      case "home": return homeScreen();
      case "trending": return trendingScreen();
      case "discover": return discoverScreen(item.id, item.discoverMode);
      case "search": return searchScreen();
      case "authors": return embeddedScreen("Author Directory", "/mirror/author-directory.html");
      case "events": return embeddedScreen("Events", "/mirror/events.html");
      case "randomizer": return embeddedScreen("Book Randomizer", "/mirror/randomizer.html");
      case "shelf": return shelfScreen();
      case "profile": return profileScreen(item.id===visible.id);
      case "space": return item.address ? <SharedSpace address={item.address} session={readerSession} catalog={spaceCatalog}
        profile={()=>setView("profile")} login={()=>openAuth("login")} loading={loading} loadError={loadError}/> : null;
      case "webpage": {
        if (!item.page) return null;
        const authorId = item.page.url.includes("/mirror/author.html?") ? new URLSearchParams(item.page.url.split("?")[1]).get("id") : null;
        if (authorId) return <AuthorShelf key={authorId+item.page.url} initialDraft={new URL(item.page.url,PUBLIC_APP_ORIGIN).searchParams.get("draft")==="1"} authorId={authorId} title={item.page.title} image={authors.find(a=>a.id===authorId)?.image} published={onFrameDocument=>embeddedScreen(item.page!.title,item.page!.url,undefined,onFrameDocument)} session={readerSession} onLogin={()=>openAuth("login")} onBook={item=>openBook(books.find(b=>b.id===item.bookId)||toBook({Book_ID:item.bookId,Author_ID:authorId,Author_Name:authors.find(a=>a.id===authorId)?.name,Title:item.title,CoverImagePath:item.coverPath||undefined}))}/>;
        return embeddedScreen(item.page.title,item.page.url);
      }
    }
  }
  function openNotification(notice: InboxNotice) {
    if (notice.category === "draft" && notice.target) {
      openEmbeddedPage(notice.target_name || "Author", `/mirror/author.html?id=${encodeURIComponent(notice.target)}&source=app&draft=1`);
    } else if (notice.category === "release" && notice.target) {
      const book=books.find(b=>b.id===notice.target);
      if(book)openBook(book);
      else openEmbeddedPage("Book Spotlight", `/mirror/book.html?id=${encodeURIComponent(notice.target)}&source=app`);
    } else if (notice.category === "krew" && notice.target) {
      openReader(notice.target);
    } else {
      setView("profile");
    }
  }
  function backButton() {
    return <button type="button" className="embedded-back" style={{minHeight: 44, maxWidth: "min(54vw, 18rem)"}} onClick={back}>
      <ArrowLeft size={18} style={{flexShrink: 0}} aria-hidden="true" />
      <span style={{whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"}}>Back to {backLabel}</span>
    </button>;
  }

  const onHome = view === "home";
  // The page title belongs above all embedded content, including author tabs and Discover filters.
  const embeddedTitle = (() => {
    switch (visible.view) {
      case "discover": return "Discover More";
      case "authors": return "Author Directory";
      case "events": return "Events";
      case "randomizer": return "Book Randomizer";
      case "webpage": {
        if (!visible.page) return "";
        const url = new URL(visible.page.url, PUBLIC_APP_ORIGIN);
        const authorId = url.pathname === "/mirror/author.html" ? url.searchParams.get("id") : null;
        return (authorId && authors.find(author=>author.id===authorId)?.name) || visible.page.title;
      }
      default: return "";
    }
  })();
  return <main className={onHome?"app-frame app-home-frame":"app-frame"}>
    <a href="#app-content" className="blk-skip-link" onClick={event => { event.preventDefault(); document.getElementById("app-content")?.focus(); }}>Skip to main content</a>
    <a href="#accessibility-settings" className="blk-skip-link" onClick={event => { event.preventDefault(); document.getElementById("accessibility-settings")?.focus(); }}>Accessibility settings</a>
    <header className={onHome?"app-header app-home-header":"app-header"}>
      {onHome ? <div className="home-brand">
        <button type="button" className="home-brand-logo" aria-label="The BLK Shelf home" onClick={() => setView("home")}><img src={LOGO} alt="" /></button>
        <div className="home-brand-copy">
          <strong>THE BLK SHELF</strong>
          <p className="home-brand-eyebrow">Black indie books, curated by mood</p>
          <h1>Where Black indie stories get found.</h1>
        </div>
      </div> : previous ? <div className="app-header-leading">
        <button type="button" className="brand-button" aria-label="Home" onClick={() => setView("home")}><img src={LOGO} alt="" /></button>
        {backButton()}
      </div> : <button type="button" className="brand-button" onClick={() => setView("home")}><img src={LOGO} alt="" /><span><strong>THE BLK SHELF</strong><small>Black stories. Center shelf.</small></span></button>}
      <div className="app-header-actions"><button type="button" className="website-link app-update-check" onClick={()=>{if(availableRelease)applyNewRelease();else void updateWatcher.current?.checkNow();}} disabled={checkingUpdate} aria-label={availableRelease?"Install app update":"Check for app updates"}>{checkingUpdate?<LoaderCircle size={15} className="spin"/>:<RefreshCw size={15}/>} {checkingUpdate?"Checking…":"Update"}{availableRelease&&<span className="app-red-dot" aria-hidden="true"/>}</button><NotificationInbox key={readerSession?.user.id || "guest"} session={readerSession} open={notificationOpen} setOpen={setNotificationOpen} onLogin={()=>openAuth("login")} onNotice={openNotification}/></div>
    </header>
    {availableRelease&&<div className="app-update-notice" role="status"><span>New BLK Shelf update available</span><button type="button" onClick={applyNewRelease}>Update now</button></div>}
    {embeddedTitle ? <div className="embedded-screen-bar">
      <div className="embedded-screen-title"><p className="eyebrow">Inside The BLK Shelf app</p><h1>{embeddedTitle}</h1></div>
      <AccessibilitySettings key="accessibility-settings" compact />
    </div> : !onHome && <AccessibilitySettings key="accessibility-settings" />}
    <div role="status" className="sr-only">{!selectedBook ? `Viewing ${current.page?.title || screenNames[view]}` : ""}</div>
    <div id="app-content" className="app-content" tabIndex={-1}>
      {loadError ? <div className="data-notice" role="alert"><LoaderCircle size={18} /> The live shelf is taking a minute. Try refreshing shortly.</div> : null}
      {screens.map(item => <div key={item.id} data-shelf-screen={item.id} hidden={item.id !== visible.id}>
        {showScreen(item)}
      </div>)}
    </div>
    {onHome && !embeddedTitle && <AccessibilitySettings key="accessibility-settings" />}
    <nav className="bottom-nav" aria-label="App navigation">{navItems.map((item) => { const Icon = item.icon; return <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)} aria-current={view === item.id ? "page" : undefined} aria-label={item.id === "shelf" && authorReleases.length ? `My Shelf, ${authorReleases.length} upcoming books from favorite authors` : item.label}><Icon size={20} strokeWidth={view === item.id ? 2.5 : 1.8} />{item.id === "shelf" && authorReleases.length ? <b className="shelf-update-badge">{authorReleases.length > 99 ? "99+" : authorReleases.length}</b> : null}<span>{item.label}</span></button>; })}</nav>
    <Sheet open={Boolean(selectedBook)} onOpenChange={(open) => { if (!open && selectedBook) back(); }}>
      <SheetContent side="right" className="book-sheet" onCloseAutoFocus={event => {
        event.preventDefault();
        requestAnimationFrame(() => {
          const target = bookOpener.current;
          if (target?.isConnected && !target.closest("[hidden]")) target.focus({preventScroll: true});
          else document.getElementById("app-content")?.focus({preventScroll: true});
        });
      }}>
        {activeDetail ? <div className="sheet-scroll">
          <div className="book-sheet-topbar">
            {backButton()}
          </div>
          <SheetHeader className="detail-header">
            <div className="detail-cover"><img src={activeDetail.cover} alt={`${activeDetail.title} cover`} onError={(event) => { event.currentTarget.src = DEFAULT_COVER; }} /></div>
            <div className="detail-title-block"><p className="eyebrow">{activeDetail.genre}</p><SheetTitle>{activeDetail.title}</SheetTitle><SheetDescription>by {activeDetail.author}</SheetDescription>{activeDetail.releaseDate ? <p className="release-date">{dateLabel(activeDetail.releaseDate)}</p> : null}</div>
          </SheetHeader>
          <div className="detail-body">
            <button type="button" className="detail-author-button" onClick={()=>void shareBook(activeDetail)}><Share2 size={19} aria-hidden="true"/>Share book</button>
            {detailLoading ? <p className="detail-purchase-status" role="status">Loading purchase links…</p> : activeDetail.links.length ? <details key={activeDetail.id} className="detail-purchase">
              <summary className="detail-buy-trigger"><span><ShoppingBag size={19} aria-hidden="true" />Where to buy</span><ChevronDown className="detail-buy-chevron" size={18} aria-hidden="true" /></summary>
              <div className="detail-purchase-options"><div className="buy-links">{activeDetail.links.map((link) => <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer">{link.label} <ExternalLink size={15} aria-hidden="true" /></a>)}</div><p className="affiliate-note">Some retailer links may be affiliate links.</p></div>
            </details> : <p className="detail-purchase-status">Purchase links coming soon</p>}
            <div className="shelf-control"><label htmlFor="shelf-status">My Shelf</label><ShelfPicker title={activeDetail.title} status={shelf[activeDetail.id]} id="shelf-status" onChange={(value) => updateShelfStatus(activeDetail, value)} /></div>
            {activeDetail.authorId ? <button type="button" className="detail-author-button" onClick={() => { openEmbeddedPage(activeDetail.author, `/mirror/author.html?id=${encodeURIComponent(activeDetail.authorId)}&source=app`); }}>About the author: {activeDetail.author}</button> : null}
            <div className="detail-favorite-actions" role="group" aria-label="Favorites">
              <button type="button" className={`author-heart detail-book-heart ${favorites.includes(activeDetail.id) ? "is-saved" : ""}`} aria-pressed={favorites.includes(activeDetail.id)} aria-label={favorites.includes(activeDetail.id) ? `Remove ${activeDetail.title} from Favorites` : `Add ${activeDetail.title} to Favorites`} onClick={() => quickSave(activeDetail)}><Heart size={18} fill={favorites.includes(activeDetail.id) ? "currentColor" : "none"} aria-hidden="true" />{favorites.includes(activeDetail.id) ? "Book favorited" : "Favorite book"}</button>
              {activeDetail.authorId ? authorHeart(activeDetail.authorId, activeDetail.author) : null}
            </div>
            {detailLoading ? <div className="detail-loading"><Skeleton className="detail-line" /><Skeleton className="detail-line" /><Skeleton className="detail-line short" /></div> : <>
              {activeDetail.description ? <section className="detail-section"><h3>About this book</h3><p>{activeDetail.description}</p></section> : null}
              <section className="detail-section"><h3>Vibes & details</h3><div className="detail-tags">{[...activeDetail.vibes, ...activeDetail.subGenres, activeDetail.spice, activeDetail.ageRange, activeDetail.representation].filter(Boolean).map((tag) => <span key={tag}>{tag}</span>)}</div><dl className="detail-facts">{activeDetail.seriesName ? <><dt>Series</dt><dd>{activeDetail.seriesName}</dd></> : null}{activeDetail.formats ? <><dt>Formats</dt><dd>{activeDetail.formats}</dd></> : null}{activeDetail.pageCount ? <><dt>Length</dt><dd>{activeDetail.pageCount} pages</dd></> : null}</dl></section>
            </>}
            {detail?.id===activeDetail.id && !detailLoading && <RelatedBooks key={"related:"+activeDetail.id} book={activeDetail} onOpen={openBook} onAuthor={()=>openEmbeddedPage(activeDetail.author, `/mirror/author.html?id=${encodeURIComponent(activeDetail.authorId)}&source=app`)}/>}
            <BookReviews key={`${activeDetail.id}-${readerSession?.user.id || "public"}`} bookId={activeDetail.id} session={readerSession} onLogin={() => openAuth("login")} onProfile={() => { setView("profile"); }} onReader={openReader} />
          </div>
        </div> : null}
      </SheetContent>
    </Sheet>
    <Dialog open={Boolean(reviewBookId)} onOpenChange={(open) => { if (!open) closeReviewDialog(); }}><DialogContent className="reader-auth-dialog review-dialog"><DialogHeader><DialogTitle>{books.find((book) => book.id === reviewBookId)?.title || "Book reactions & reviews"}</DialogTitle><DialogDescription>Ratings and reviews from readers of The BLK Shelf.</DialogDescription></DialogHeader>{reviewBookId ? <BookReviews key={`${reviewBookId}-${readerSession?.user.id || "public"}`} bookId={reviewBookId} session={readerSession} onLogin={() => openAuth("login")} onProfile={() => { closeReviewDialog(); setView("profile"); }} onReader={handle=>{closeReviewDialog();openReader(handle);}} /> : null}</DialogContent></Dialog>
    <Dialog open={Boolean(manageBookId)} onOpenChange={(open) => { if (!open) setManageBookId(null); }}><DialogContent className="reader-auth-dialog shelf-manager-dialog"><DialogHeader><DialogTitle>{books.find((book) => book.id === manageBookId)?.title || "Save this book"}</DialogTitle><DialogDescription>Keep Favorites and your reading progress together.</DialogDescription></DialogHeader>{manageBookId ? <div className="social-open-actions"><button type="button" className={`detail-favorite ${favorites.includes(manageBookId) ? "is-saved" : ""}`} aria-pressed={favorites.includes(manageBookId)} onClick={() => { const bookId = manageBookId; setManageBookId(null); void persistShelfAction({ bookId, favorite: !favorites.includes(bookId) }); }}><Heart size={19} fill={favorites.includes(manageBookId) ? "currentColor" : "none"} />{favorites.includes(manageBookId) ? "Remove from Favorites" : "Add to Favorites"}</button><div className="shelf-manager-selection"><label htmlFor="manage-shelf-status">Reading status</label><ShelfPicker id="manage-shelf-status" title={books.find((book) => book.id === manageBookId)?.title || "this book"} status={shelf[manageBookId]} onChange={(value) => { const bookId = manageBookId; setManageBookId(null); void persistShelfAction({ bookId, status: value === "remove" ? null : value as ShelfStatus }); }} /></div></div> : null}</DialogContent></Dialog>
    <Dialog open={Boolean(socialLink)} onOpenChange={(open) => { if (!open) setSocialLink(null); }}><DialogContent className="reader-auth-dialog"><DialogHeader><DialogTitle>Open {socialLink?.label}</DialogTitle><DialogDescription>Your phone may open the installed app. If it doesn’t, this link opens the same profile in your browser.</DialogDescription></DialogHeader>{socialLink ? <div className="social-open-actions"><a className="primary-button" href={socialLink.url} target="_blank" rel="noopener noreferrer">Open {socialLink.label} (app or browser)</a><button type="button" className="account-quiet-button" onClick={() => { void navigator.clipboard.writeText(socialLink.url).then(() => toast.success("Profile link copied"), () => toast.error("Couldn't copy the link. Please open it instead.")); }}>Copy profile link</button></div> : null}</DialogContent></Dialog>
    <Dialog open={authDialogOpen} onOpenChange={(open) => { if (!open && (authBusy || recoveryActive.current)) return; setAuthDialogOpen(open); if (!open) { setPendingShelfAction(null); setAuthPurpose("reader"); } }}>
      <DialogContent className="reader-auth-dialog">
        <DialogHeader>
          <div className="auth-mark"><LockKeyhole size={22} /></div>
          <DialogTitle>{authMode === "reset" ? "Choose a new password" : authMode === "forgot" ? "Reset your password" : authPurpose === "author" ? authMode === "signup" ? "Create your secure author login" : "Connect your author account" : authMode === "signup" ? "Create your reader account" : "Welcome back"}</DialogTitle>
          <DialogDescription>{authMode === "reset" ? "Choose a new password for your existing reader account." : authMode === "forgot" ? "Enter your account email to receive a secure reset link." : authPurpose === "author" ? "Sign in or create an account, then verify your approved author record. You do not need to create a public reader profile." : authMode === "signup" ? "Save books, build your Favorites, and keep your shelf on every device." : "Log in to pick up right where you left off."}</DialogDescription>
        </DialogHeader>
        {authMode === "login" || authMode === "signup" ? <div className="auth-mode-switch" role="group" aria-label="Account action">
          <button type="button" disabled={authBusy || resendBusy} className={authMode === "signup" ? "active" : ""} onClick={() => { setAuthMode("signup"); setAuthError(""); setAuthNotice(""); }}>Create account</button>
          <button type="button" disabled={authBusy || resendBusy} className={authMode === "login" ? "active" : ""} onClick={() => { setAuthMode("login"); setAuthError(""); setAuthNotice(""); }}>Log in</button>
        </div> : null}
        <form className="auth-form" onSubmit={submitAuth}>
          {authMode === "signup" ? <label><span>Name</span><input value={authName} onChange={(event) => setAuthName(event.target.value)} autoComplete="name" placeholder="Your name" /></label> : null}
          {authMode !== "reset" ? <label><span>Email</span><input type="email" disabled={resendBusy || authBusy} value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} autoComplete="email" placeholder={authPurpose==="author"?"you@example.com":"reader@email.com"} /></label> : null}
          {authMode !== "forgot" ? <PasswordField key={authMode} label={authMode === "reset" ? "New password" : "Password"} disabled={authBusy} value={authPassword} onChange={setAuthPassword} autoComplete={authMode === "login" ? "current-password" : "new-password"} placeholder="At least 8 characters" /> : null}
          {authMode === "reset" ? <PasswordField label="Confirm new password" disabled={authBusy} value={authConfirmPassword} onChange={setAuthConfirmPassword} autoComplete="new-password" placeholder="Repeat your new password" /> : null}
          {authMode === "login" ? <button className="auth-resend-button" type="button" disabled={authBusy || resendBusy} onClick={() => { setAuthMode("forgot"); setAuthPassword(""); setAuthError(""); setAuthNotice(""); }}>Forgot password?</button> : null}
          {authError ? <p className="auth-message auth-error" role="alert">{authError}</p> : null}
          {authNotice ? <p className="auth-message auth-notice" role="status">{authNotice}</p> : null}
          <button type="submit" className="auth-submit" disabled={authBusy || resendBusy || (authMode === "forgot" && resendSeconds > 0)}>{authBusy ? <><LoaderCircle size={17} className="spin" /> One moment…</> : authMode === "reset" ? "Update password" : authMode === "forgot" ? resendSeconds > 0 ? `Send again (${resendSeconds}s)` : "Send reset link" : authMode === "signup" ? "Create my account" : "Log in"}</button>
          {authMode === "forgot" ? <button type="button" className="auth-resend-button" disabled={authBusy} onClick={() => { setAuthMode("login"); setAuthError(""); setAuthNotice(""); }}>Back to log in</button> : null}
          {authMode === "reset" ? <button type="button" className="auth-resend-button" disabled={authBusy} onClick={cancelRecovery}>Cancel and request a new link</button> : null}
        </form>
        {authMode === "login" ? <div className="auth-resend"><p>Still waiting for your confirmation email? Enter the email you signed up with above.</p><button type="button" className="auth-resend-button" disabled={authBusy || resendBusy || resendSeconds > 0 || !authEmail.trim()} onClick={() => void resendConfirmation()}>{resendBusy ? <><LoaderCircle size={17} className="spin" /> Sending…</> : resendSeconds > 0 ? `Resend confirmation email (${resendSeconds}s)` : "Resend confirmation email"}</button></div> : null}
        <p className="auth-footnote">{authPurpose==="author"?"Only verified, approved author records can be connected.":"Browsing stays public. Log in to save books, react to them, or publish a review."}</p>
      </DialogContent>
    </Dialog>
    <Toaster position="top-center" />
  </main>;
}
