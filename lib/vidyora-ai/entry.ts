/** Safe SPA hash/route target after Vidyora AI SSO (e.g. add, templates, catalogue). */
export function sanitizeVidyoraAiNext(value?: string | null): string {
  if (!value) return "";
  const cleaned = value.replace(/^#/, "").trim();
  if (!cleaned) return "";
  if (!/^[a-zA-Z0-9/_-]{1,80}$/.test(cleaned)) return "";
  return cleaned;
}

/** Storefront entry: always go through SSO so guests must log into Vidyora first. */
export function vidyoraAiEntryHref(href: string): string {
  let next = "";
  try {
    const parsed = new URL(href, "https://vidyora.local");
    next = sanitizeVidyoraAiNext(parsed.hash || parsed.searchParams.get("next"));
  } catch {
    next = "";
  }
  return next
    ? `/api/vidyora-ai/sso?next=${encodeURIComponent(next)}`
    : "/api/vidyora-ai/sso";
}

export function isVidyoraAiHref(href: string) {
  return (
    href === "/vidyora-ai" ||
    href.startsWith("/vidyora-ai/") ||
    href.startsWith("/vidyora-ai#") ||
    href.startsWith("/api/vidyora-ai/sso")
  );
}
