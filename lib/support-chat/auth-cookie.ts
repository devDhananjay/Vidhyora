import { cookies } from "next/headers";

const SUPPORT_TOKENS_COOKIE = "vidyora-support-tokens";
const MAX_TOKENS = 10;

type TokenMap = Record<string, string>;

export async function readSupportThreadTokens(): Promise<TokenMap> {
  try {
    const store = await cookies();
    const raw = store.get(SUPPORT_TOKENS_COOKIE)?.value;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: TokenMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === "string" && typeof v === "string" && k && v) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function grantSupportThreadCookie(
  threadId: string,
  guestToken: string,
) {
  try {
    const existing = await readSupportThreadTokens();
    const entries = Object.entries({ ...existing, [threadId]: guestToken }).slice(
      -MAX_TOKENS,
    );
    const store = await cookies();
    store.set(SUPPORT_TOKENS_COOKIE, JSON.stringify(Object.fromEntries(entries)), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  } catch {
    // Ignore when called outside mutable cookie context
  }
}
