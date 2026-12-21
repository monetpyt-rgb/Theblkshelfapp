"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Heart, ThumbsUp, MessageSquareText, Flag, EyeOff, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { readerApi } from "@/lib/reader-api-client";
import { MAX_REVIEW_LENGTH, REACTIONS, reactionLabel, reactionValue, reviewError } from "@/lib/review-rules";
import type { ReaderSession } from "@/lib/reader-auth";

type Review = { id: string; rating: number; review: string; displayName: string; profileHandle?: string|null; containsSpoilers?: boolean; updatedAt: string };
type ReviewData = { reviews: Review[]; count: number; average: number; reactions?: { couldHaveBeenBetter:number; likedIt:number; loveIt:number }; mine: Review | null; displayName: string };

export function ReviewReaction({ rating }: { rating: number }) {
  const value = reactionValue(rating);
  return <span className="review-reaction" data-reaction={value}>{reactionLabel(rating)}</span>;
}
// Alias retained for any older callers during the release.
export const ReviewStars = ReviewReaction;

const REPORT_REASONS = ["Harassment", "Hate speech", "Spam", "Spoilers", "Personal information", "Off topic", "Suspected manipulation", "Other"];

export function ReviewBody({ review, containsSpoilers }: { review: string; containsSpoilers?: boolean }) {
  const [revealed, setRevealed] = useState(false);
  if (!review) return <p className="rating-only">Reaction only</p>;
  if (!containsSpoilers) return <p>{review}</p>;
  return <div className="mt-2 min-w-0">
    <Button type="button" variant="outline" size="sm" className="h-auto min-h-10 whitespace-normal text-left" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
      <EyeOff size={16} aria-hidden="true" /> {revealed ? "Hide spoiler" : "Contains spoilers · Reveal review"} <ChevronDown size={16} className={revealed ? "rotate-180" : ""} aria-hidden="true" />
    </Button>
    {revealed ? <p>{review}</p> : null}
  </div>;
}

function ReportReview({ reviewId, session, onLogin }: { reviewId: string; session: ReaderSession | null; onLogin: () => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session) { onLogin(); return; }
    if (!reason || (reason === "Other" && !details.trim())) { setError("Choose a reason and add details if you select Other."); return; }
    setBusy(true); setError("");
    try {
      await readerApi("/api/reviews", session, "POST", { reviewId, reason, details });
      setSent(true); setOpen(false);
      toast.success("Your report is in the moderation queue.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Your report couldn't be submitted."); }
    finally { setBusy(false); }
  }
  if (sent) return <p role="status" className="review-rule">Report received. Our team will review it.</p>;
  return <section className="mt-2 min-w-0" aria-label="Review reporting">
    <Button type="button" variant="ghost" size="sm" className="min-h-10" aria-expanded={open} aria-controls={id} onClick={() => { if (!session) onLogin(); else setOpen(!open); }}>
      <Flag size={15} aria-hidden="true" /> {open ? "Cancel report" : "Report review"}
    </Button>
    {open && session ? <form id={id} className="review-form mt-2 min-w-0" onSubmit={send}>
      <h4>Report this review</h4>
      <p className="review-rule">Report harmful or abusive content, not honest criticism. Only the moderation team can see your report or decide whether to remove a review.</p>
      <label htmlFor={id+"-reason"}>Reason (required)</label>
      <select className="w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-foreground" id={id+"-reason"} value={reason} onChange={(event) => { setReason(event.target.value); setError(""); }} required disabled={busy}>
        <option value="">Select a reason</option>
        {REPORT_REASONS.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <label htmlFor={id+"-details"}>Additional details {reason === "Other" ? "(required)" : "(optional)"}</label>
      <Textarea id={id+"-details"} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Tell our team what happened." maxLength={1000} rows={4} required={reason === "Other"} disabled={busy} />
      <p className="review-rule" aria-live="polite">{details.length}/1000</p>
      {error ? <p role="alert" className="auth-message auth-error">{error}</p> : null}
      <Button type="submit" disabled={busy || !reason || (reason === "Other" && !details.trim())}>{busy ? "Sending…" : "Submit report"}</Button>
    </form> : null}
  </section>;
}

export function BookReviews({ bookId, session, onLogin, onProfile, onReader }: { bookId: string; session: ReaderSession | null; onLogin: () => void; onProfile: () => void; onReader:(handle:string)=>void }) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [moreBusy, setMoreBusy] = useState(false);
  const draftTouched = useRef(false);
  const formId = useId();

  useEffect(() => {
    let active = true;
    setLoading(true); setLoadError("");
    readerApi<ReviewData>(`/api/reviews?bookId=${encodeURIComponent(bookId)}`, session).then((result) => {
      if (!active) return;
      setData(result);
      if (!draftTouched.current) { setRating(reactionValue(result.mine?.rating || 0)); setReview(result.mine?.review || ""); setContainsSpoilers(Boolean(result.mine?.containsSpoilers)); }
    }).catch((failure) => { if (active) setLoadError(failure.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookId, session?.access_token, revision]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session) { onLogin(); return; }
    const invalid = reviewError(rating, review);
    setError(invalid);
    if (invalid) return;
    setBusy(true);
    try {
      await readerApi(`/api/reviews`, session, "PUT", { bookId, rating, review, containsSpoilers: Boolean(review.trim()) && containsSpoilers });
      draftTouched.current = false;
      setRevision((value) => value + 1);
      toast.success("Your reaction and review are saved.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Your review couldn't be saved."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!session) return;
    setBusy(true); setError("");
    try {
      await readerApi(`/api/reviews?bookId=${encodeURIComponent(bookId)}`, session, "DELETE");
      draftTouched.current = false; setRating(0); setReview(""); setContainsSpoilers(false); setRevision((value) => value + 1);
      toast.success("Your review was removed.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Your review couldn't be removed."); }
    finally { setBusy(false); }
  }

  async function loadMore() {
    if (!data || moreBusy) return;
    setMoreBusy(true);
    try {
      const next = await readerApi<ReviewData>(`/api/reviews?bookId=${encodeURIComponent(bookId)}&offset=${data.reviews.length}`, session);
      setData((current) => current ? { ...next, reviews: [...current.reviews, ...next.reviews.filter((entry) => !current.reviews.some((existing) => existing.id === entry.id))] } : next);
    } catch (failure) { toast.error(failure instanceof Error ? failure.message : "More reviews couldn't be loaded."); }
    finally { setMoreBusy(false); }
  }

  return <section className="book-reviews" aria-label="Book reactions and reviews">
    <div className="reviews-heading"><h3>Reactions & reviews</h3>{data?.count ? <span>{data.count} reader {data.count === 1 ? "reaction" : "reactions"}</span> : null}</div>
    {data?.reactions&&data.count>0?<div className="reaction-summary" aria-label="Reader reaction totals">{REACTIONS.map(r=><span key={r.value} data-reaction={r.value}><strong>{data.reactions![r.key]}</strong> {r.label}</span>)}</div>:null}
    {loading ? <p className="review-notice"><LoaderCircle size={17} className="spin" /> Loading reviews…</p> : loadError ? <div role="alert" className="review-notice"><p>{loadError}</p><Button variant="outline" onClick={() => setRevision((value) => value + 1)}>Try again</Button></div> : <>
      {session ? <form className="review-form" onSubmit={submit}>
        <h4>{data?.mine ? "Your reaction & review" : "How did you feel about this book?"}</h4>
        <p className="review-byline">Public name: <strong>{data?.displayName || "Reader"}</strong> <button type="button" onClick={onProfile}>Change in My Shelf</button></p>
        <RadioGroup className="rating-picker reaction-picker" aria-label="Your book reaction" value={String(rating)} onValueChange={(value) => { draftTouched.current = true; setRating(Number(value)); setError(""); }} disabled={busy}>
          {REACTIONS.map(({value,label}) => {const Icon=value===3?MessageSquareText:value===4?ThumbsUp:Heart;return <label key={value} data-reaction={value} className={value === rating ? "selected" : ""} htmlFor={`${formId}-reaction-${value}`}><RadioGroupItem id={`${formId}-reaction-${value}`} value={String(value)} aria-label={label} /><Icon size={22} aria-hidden="true" /><span>{label}</span></label>;})}
        </RadioGroup>
        <label htmlFor={`${formId}-review`}>Your written review {rating === 3 ? "(required)" : "(optional)"}</label>
        <Textarea id={`${formId}-review`} value={review} disabled={busy} maxLength={MAX_REVIEW_LENGTH} required={rating === 3} rows={5} aria-describedby={`${formId}-rule`} aria-invalid={Boolean(error)} onChange={(event) => { draftTouched.current = true; setReview(event.target.value); setError(""); }} placeholder="What worked for you—or what didn’t?" />
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5 shrink-0 accent-current" checked={containsSpoilers} disabled={busy || !review.trim()} onChange={(event) => { draftTouched.current = true; setContainsSpoilers(event.target.checked); }} />
          Contains spoilers (hide review text until revealed)
        </label>
        <p id={`${formId}-rule`} className={`review-rule ${rating > 0 && rating <= 3 ? "required" : ""}`}>“Could’ve Been Better” requires a written review of at least two complete sentences. A written review is optional for “Liked It” and “Love It.”</p>
        {error ? <p className="auth-message auth-error" role="alert">{error}</p> : null}
        <div className="review-form-actions"><Button type="submit" disabled={busy || !rating}>{busy ? "Saving…" : data?.mine ? "Update review" : "Publish reaction & review"}</Button>{data?.mine ? <AlertDialog><AlertDialogTrigger asChild><Button type="button" variant="ghost" disabled={busy}>Delete review</Button></AlertDialogTrigger><AlertDialogContent className="reader-auth-dialog"><AlertDialogHeader><AlertDialogTitle>Delete your reaction and review?</AlertDialogTitle><AlertDialogDescription>This removes your public reaction and review for this book.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction onClick={() => void remove()}>Delete review</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog> : null}</div>
      </form> : <div className="review-login"><p>Log in to react to or review this book.</p><Button onClick={onLogin}>Log in to review</Button></div>}
      <div className="public-reviews">{data?.reviews.length ? data.reviews.map((entry) => <article className="public-review" key={entry.id}><div>{entry.profileHandle ? <button type="button" className="ss-review-link" onClick={()=>onReader(entry.profileHandle!)}>{entry.displayName} <small>@{entry.profileHandle}</small></button> : <strong>{entry.displayName}</strong>}<ReviewReaction rating={entry.rating} /></div><time dateTime={entry.updatedAt}>{new Date(entry.updatedAt).toLocaleDateString()}</time><ReviewBody key={entry.updatedAt} review={entry.review} containsSpoilers={entry.containsSpoilers} />{data.mine?.id !== entry.id ? <ReportReview key={entry.id + ":" + (session?.user?.id ?? "guest")} reviewId={entry.id} session={session} onLogin={onLogin} /> : null}</article>) : <p className="review-notice">No reactions yet.</p>}</div>
      {data && data.reviews.length < data.count ? <Button variant="outline" onClick={() => void loadMore()} disabled={moreBusy}>{moreBusy ? "Loading…" : "More reviews"}</Button> : null}
    </>}
  </section>;
}
