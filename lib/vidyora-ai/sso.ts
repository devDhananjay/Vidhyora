import { createHmac } from "crypto";
import { sanitizeVidyoraAiNext } from "@/lib/vidyora-ai/entry";

const TOKEN_TTL_SECONDS = 120;

function ssoSecret() {
  const value =
    process.env.VIDYORA_AI_SSO_SECRET ||
    process.env.SELLER_AI_SSO_SECRET ||
    process.env.AUTH_SECRET;
  if (!value || value.length < 24) {
    throw new Error("VIDYORA_AI_SSO_SECRET (or AUTH_SECRET) is not configured");
  }
  return value;
}

function b64url(value: string | Buffer) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function mintVidyoraAiSsoToken(input: {
  email: string;
  name?: string | null;
}) {
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes("@") || email.length > 254) {
    throw new Error("Invalid SSO email");
  }
  const payload = b64url(
    JSON.stringify({
      email,
      name: (input.name || "").trim().slice(0, 120),
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    }),
  );
  const signature = createHmac("sha256", ssoSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function vidyoraAiPublicUrl() {
  return (
    process.env.VIDYORA_AI_PUBLIC_URL?.replace(/\/$/, "") ||
    "https://vidyora.co.in/vidyora-ai"
  );
}

export function vidyoraAiStorefrontOrigin(requestUrl: URL) {
  if (process.env.NODE_ENV !== "production") return requestUrl.origin;
  for (const setting of [process.env.AUTH_URL, process.env.NEXTAUTH_URL, vidyoraAiPublicUrl()]) {
    if (!setting) continue;
    try {
      const target = new URL(setting);
      if (target.protocol === "https:" && !target.username && !target.password &&
          !["0.0.0.0", "127.0.0.1", "localhost", "[::1]"].includes(target.hostname)) {
        return target.origin;
      }
    } catch {
      // Try the next configured public origin.
    }
  }
  return "https://vidyora.co.in";
}

export function vidyoraAiConsumeUrl(token: string, next?: string | null) {
  const url = new URL(`${vidyoraAiPublicUrl()}/api/sso/consume`);
  url.searchParams.set("token", token);
  const safeNext = sanitizeVidyoraAiNext(next);
  if (safeNext) url.searchParams.set("next", safeNext);
  return url.toString();
}
