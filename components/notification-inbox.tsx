"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BookOpen, Check, ChevronDown, RefreshCw, Trash2, UsersRound, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DraftNotificationSettings } from "./draft-notification-settings";
import { localDay } from "@/lib/reading-goals";
import { SHELFLING_CARE_CHANGED } from "@/lib/shelflings";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase-config";
import type { ReaderSession } from "@/lib/reader-auth";

export type InboxNotice = {
  id: string;
  category: "draft" | "krew" | "feeding" | "release" | "submission";
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
  target: string | null;
  target_name: string | null;
};

const labels = { draft: "Draft Shelf", krew: "Krew", feeding: "Shelflings", release: "Upcoming release", submission: "Author submission" };
const icons = { draft: BookOpen, krew: UsersRound, feeding: Bell, release: BookOpen, submission: BookOpen };

async function inboxRpc<T>(session: ReaderSession, name: "inbox" | "update", body: object): Promise<T> {
  const res = await fetch(SUPABASE_URL + "/rest/v1/rpc/blk_notification_" + name, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error("Couldn't sync notifications. Please try again.");
  return res.status === 204 ? null as T : res.json().catch(() => null) as Promise<T>;
}

export function NotificationInbox({ session, open, setOpen, onLogin, onNotice }: {
  session: ReaderSession | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  onLogin: () => void;
  onNotice: (notice: InboxNotice) => void;
}) {
  const [notices, setNotices] = useState<InboxNotice[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const seq = useRef(0), mutating = useRef(false);
  const active = useRef(true);
  const load = useCallback(async (force = false) => {
    if (!session || (mutating.current && !force)) return;
    const id = ++seq.current;
    try {
      const rows = await inboxRpc<InboxNotice[]>(session, "inbox", { p_day: localDay() });
      if (!Array.isArray(rows)) throw new Error("Couldn’t load notifications.");
      if (active.current && seq.current === id) {
        setNotices(rows);
        setError("");
      }
    } catch (e) {
      if (active.current && seq.current === id) setError(e instanceof Error ? e.message : "Couldn't sync notifications.");
    }
  }, [session?.access_token]);
  useEffect(() => {
    active.current = true;
    if (!session) return;
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const events = ["focus", "online", "blk-kin-changed", SHELFLING_CARE_CHANGED, "blk-notifications-changed"];
    void load();
    const timer = window.setInterval(refresh, 30000);
    events.forEach(event => window.addEventListener(event, refresh));
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active.current = false;
      seq.current++;
      window.clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, refresh));
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, session?.user.id]);
  useEffect(() => {
    if (open) void load();
    else { setConfirmClear(false); setSettings(false); }
  }, [open, load]);

  async function change(ids: string[], dismiss: boolean, navigate?: InboxNotice) {
    if (!session || mutating.current) return;
    if (!ids.length) {
      if (navigate) { setOpen(false); onNotice(navigate); }
      return;
    }
    mutating.current = true;
    seq.current++;
    setBusy(true); setError(""); setConfirmClear(false);
    try {
      // Only the IDs visible at the moment of the action are changed.
      // Chunk long lists rather than silently leaving old alerts behind.
      const day = localDay();
      for (let i = 0; i < ids.length; i += 1000) {
        await inboxRpc(session, "update", { p_day: day, p_ids: ids.slice(i, i + 1000), p_dismiss: dismiss });
      }
      if (!active.current) return;
      const changed = new Set(ids);
      const now = new Date().toISOString();
      setNotices(rows => rows?.flatMap(n => !changed.has(n.id) ? [n] : dismiss ? [] : [{ ...n, read_at: n.read_at || now }]) ?? null);
      if (navigate) { setOpen(false); onNotice(navigate); }
      await load(true);
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "Couldn't save your changes.");
    } finally {
      mutating.current = false;
      if (active.current) setBusy(false);
    }
  }

  const rows = notices ?? [];
  const unread = rows.filter(n => !n.read_at);
  const viewed = rows.filter(n => n.read_at);
  const ids = (items: InboxNotice[]) => items.map(n => n.id);

  return <Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger asChild>
      <button type="button" className="website-link app-notification-bell" aria-label={unread.length ? `Notifications, ${unread.length} unread` : "Notifications"}>
        <Bell size={21} aria-hidden="true" />
        {unread.length > 0 && <span className="app-red-dot" aria-hidden="true" />}
      </button>
    </SheetTrigger>
    <SheetContent side="right" className="notification-drawer" showCloseButton={false}>
      <div className="notification-head">
        <div><SheetTitle>Notifications</SheetTitle><SheetDescription>{session ? `${unread.length} unread` : "Your BLK Shelf updates"}</SheetDescription></div>
        <button type="button" className="notification-icon-button" aria-label="Close notifications" onClick={() => setOpen(false)}><X size={23}/></button>
      </div>
      {!session ? <div className="notification-empty"><Bell size={30}/><h3>Stay in the loop</h3><p>Sign in to see your personal notifications.</p><button className="notification-action" onClick={() => {setOpen(false);onLogin();}}>Log in</button></div> : <>
        <div className="notification-tools">
          <button type="button" disabled={busy || !unread.length} onClick={() => void change(ids(unread),false)}><Check size={16}/> Mark all read</button>
          <button type="button" disabled={busy || !viewed.length} onClick={() => void change(ids(viewed),true)}>Clear read</button>
          <button type="button" disabled={busy || !rows.length} onClick={() => setConfirmClear(v=>!v)}><Trash2 size={16}/> Clear all</button>
          <button type="button" className="notification-icon-button" aria-label="Refresh notifications" disabled={busy} onClick={() => void load()}><RefreshCw size={18}/></button>
        </div>
        {confirmClear && <div className="notification-confirm"><p>Clear all current notifications? This won’t change your subscriptions, Krew, submissions or goals.</p><div><button type="button" onClick={() => setConfirmClear(false)}>Cancel</button><button type="button" onClick={() => void change(ids(rows),true)}>Clear all notifications</button></div></div>}
        {error && <p className="notification-error" role="alert">{error} <button type="button" onClick={() => void load()}>Retry</button></p>}
        <div className="notification-scroll" role="region" aria-label="Your notifications" tabIndex={0}>
          {notices === null && !error ? <p role="status">Loading your notifications…</p> : notices !== null && rows.length === 0 ? <div className="notification-empty"><Bell size={30}/><h3>You're all caught up!</h3><p>New updates will appear here.</p></div> : rows.map(n => {
            const Icon = icons[n.category] || Bell;
            return <article key={n.id} className="notification-item" data-unread={!n.read_at}>
              <button type="button" className="notification-item-main" disabled={busy} onClick={() => void change(n.read_at ? [] : [n.id],false,n)}>
                <Icon className="notification-item-icon" size={20} aria-hidden="true"/>
                <span><small>{labels[n.category]} {!n.read_at && <span className="notification-new">· New</span>}</small><strong>{n.title}</strong><span>{n.message}</span><small>{new Date(n.created_at).toLocaleDateString()}</small></span>
              </button>
              <div className="notification-item-actions">
                {!n.read_at && <button type="button" className="notification-icon-button" disabled={busy} aria-label={`Mark ${n.title} read`} onClick={() => void change([n.id],false)}><Check size={18}/></button>}
                <button type="button" className="notification-icon-button" disabled={busy} aria-label={`Delete notification: ${n.title}`} onClick={() => void change([n.id],true)}><Trash2 size={18}/></button>
              </div>
            </article>;
          })}
        </div>
        <div className="notification-settings">
          <button type="button" className="notification-settings-toggle" aria-expanded={settings} onClick={() => setSettings(v => !v)}>Draft Shelf alert settings <ChevronDown size={18}/></button>
          {settings && <DraftNotificationSettings session={session}/>}
        </div>
      </>}
    </SheetContent>
  </Sheet>;
}
