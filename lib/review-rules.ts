export const MAX_REVIEW_LENGTH = 5000;
export const MAX_DISPLAY_NAME_LENGTH = 40;

// Keep the historical 1–5 rating values in storage; present three reactions.
export const REACTIONS = [
  { value: 3, label: "Could’ve Been Better", key: "couldHaveBeenBetter" },
  { value: 4, label: "Liked It", key: "likedIt" },
  { value: 5, label: "Love It", key: "loveIt" },
] as const;
export function reactionValue(rating: number) { return rating >= 5 ? 5 : rating === 4 ? 4 : rating >= 1 ? 3 : 0; }
export function reactionLabel(rating: number) { return REACTIONS.find(r => r.value === reactionValue(rating))?.label || "No reaction"; }

export function sentenceCount(value: string) {
  // Protect common abbreviations and decimal points from being counted as sentences.
  const text = value.trim()
    .replace(/\.{2,}/g, "…")
    .replace(/\b(?:Mr|Mrs|Ms|Dr|Prof|Jr|Sr|St|vs|etc)\./gi, (match) => match.replaceAll(".", "·"))
    .replace(/\b(?:e\.g\.|i\.e\.)/gi, (match) => match.replaceAll(".", "·"))
    .replace(/(\d)\.(?=\d)/g, "$1·")
    .replace(/\b([A-Z])\.(?=\s+[A-Z][a-z])/g, "$1·");
  return (text.match(/[^.!?]+[.!?]+/gu) || []).filter((sentence) => /[\p{L}\p{N}]/u.test(sentence)).length;
}

export function reviewError(rating: unknown, review: unknown) {
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) return "Choose how you felt about this book.";
  if (typeof review !== "string") return "Enter your review as text.";
  if (review.length > MAX_REVIEW_LENGTH) return `Keep your review under ${MAX_REVIEW_LENGTH.toLocaleString()} characters.`;
  if (rating <= 3 && sentenceCount(review) < 2) return "“Could’ve Been Better” requires a written review of at least two complete sentences. End each sentence with a period, question mark, or exclamation point.";
  return "";
}
