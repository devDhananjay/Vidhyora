import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { sanitizeVidyoraAiNext } from "@/lib/vidyora-ai/entry";
import { mintVidyoraAiSsoToken, vidyoraAiConsumeUrl, vidyoraAiStorefrontOrigin } from "@/lib/vidyora-ai/sso";

export const dynamic = "force-dynamic";

function loginRedirect(requestUrl: URL, next: string) {
  const callback = next
    ? `/api/vidyora-ai/sso?next=${encodeURIComponent(next)}`
    : "/api/vidyora-ai/sso";
  const login = new URL("/login", vidyoraAiStorefrontOrigin(requestUrl));
  login.searchParams.set("callbackUrl", callback);
  return NextResponse.redirect(login);
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const next = sanitizeVidyoraAiNext(requestUrl.searchParams.get("next"));
  try {
    const session = await auth();
    const email = session?.user?.email?.trim().toLowerCase();
    if (!session?.user || !email) {
      return loginRedirect(requestUrl, next);
    }
    const token = mintVidyoraAiSsoToken({
      email,
      name: session.user.name,
    });
    return NextResponse.redirect(vidyoraAiConsumeUrl(token, next));
  } catch (error) {
    console.error("vidyora-ai sso failed", error);
    const fallback = new URL("/login", vidyoraAiStorefrontOrigin(requestUrl));
    fallback.searchParams.set("error", "vidyora-ai-sso");
    return NextResponse.redirect(fallback);
  }
}
