/**
 * Seasonal storefront themes for Vidyora.
 * Christmas through early January; New Year style can replace later.
 * Force: NEXT_PUBLIC_FESTIVE_THEME=christmas|newyear or NEXT_PUBLIC_CHRISTMAS_DECOR=1
 */
export type FestiveTheme = "christmas" | "newyear" | null;

export function getFestiveTheme(now = new Date()): FestiveTheme {
  const forced = process.env.NEXT_PUBLIC_FESTIVE_THEME?.trim().toLowerCase();
  if (forced === "christmas" || forced === "newyear") return forced;
  if (process.env.NEXT_PUBLIC_CHRISTMAS_DECOR === "1") return "christmas";
  if (process.env.NODE_ENV === "development") return "christmas";

  const m = now.getMonth();
  const d = now.getDate();
  if (m === 11 && d <= 26) return "christmas";
  // Keep Christmas until New Year decor ships
  if ((m === 11 && d >= 27) || (m === 0 && d <= 5)) return "christmas";
  return null;
}

export function isChristmasSeason(now = new Date()) {
  return getFestiveTheme(now) === "christmas";
}
