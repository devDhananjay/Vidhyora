/** Format like ContentVerse: 82.0K, 1.2M, or plain under 1000. */
export function formatVisitorCount(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1)}K`;
  }
  return String(n);
}
