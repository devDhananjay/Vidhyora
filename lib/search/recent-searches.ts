const RECENT_KEY = "vidyora-recent-searches";
const MAX_RECENT = 6;

export const TRENDING_SEARCH_CHIPS: Array<{ label: string; q: string }> = [
  { label: "Earrings under ₹500", q: "Gold finish earrings under 500" },
  { label: "Anti-tarnish rings", q: "Daily wear anti-tarnish rings" },
  { label: "Office wear", q: "Office wear jewellery" },
  { label: "Haldi jewellery", q: "Haldi function jewellery" },
  { label: "Gifts under ₹999", q: "Gift for wife under 999" },
  { label: "College wear", q: "Simple jewellery for college girls" },
];

export function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  if (typeof window === "undefined") return [];
  const trimmed = query.trim();
  if (trimmed.length < 2) return readRecentSearches();
  const existing = readRecentSearches().filter(
    (entry) => entry.toLowerCase() !== trimmed.toLowerCase(),
  );
  const next = [trimmed, ...existing].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function removeRecentSearch(query: string): string[] {
  if (typeof window === "undefined") return [];
  const next = readRecentSearches().filter(
    (entry) => entry.toLowerCase() !== query.trim().toLowerCase(),
  );
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    window.localStorage.removeItem(RECENT_KEY);
  } catch {
    // ignore
  }
  return [];
}

/**
 * Split text into highlighted and plain segments for safe React rendering (no innerHTML).
 */
export function splitHighlightSegments(
  text: string,
  query: string,
): Array<{ text: string; match: boolean }> {
  const tokens = query
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return [{ text, match: false }];

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);
  const tokenSet = new Set(tokens.map((t) => t.toLowerCase()));

  return parts
    .filter(Boolean)
    .map((part) => ({
      text: part,
      match: tokenSet.has(part.toLowerCase()),
    }));
}
