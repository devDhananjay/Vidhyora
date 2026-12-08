import { NextResponse } from "next/server";
import { releaseStaleCheckoutHolds } from "@/lib/orders/checkout-stock-hold";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorize(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return {
      ok: false as const,
      status: 503,
      error: "CRON_SECRET is not configured",
    };
  }
  const header = request.headers.get("authorization") || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const querySecret = new URL(request.url).searchParams.get("secret") || "";
  if (bearer !== secret && querySecret !== secret) {
    return { ok: false as const, status: 401, error: "Unauthorized" };
  }
  return { ok: true as const };
}

/**
 * Releases expired Razorpay checkout stock holds (30 min payment window).
 * Schedule: GET/POST /api/cron/release-checkout-holds with Authorization: Bearer $CRON_SECRET
 */
async function run(request: Request) {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const released = await releaseStaleCheckoutHolds({ onlyExpired: true });
    return NextResponse.json({ ok: true, released });
  } catch (error) {
    console.error("release-checkout-holds cron failed:", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed",
      },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
