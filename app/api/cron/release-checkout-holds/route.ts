import { NextResponse } from "next/server";
import { releaseStaleCheckoutHolds } from "@/lib/orders/checkout-stock-hold";
import { authorizeCronRequest } from "@/lib/security/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Releases expired Razorpay checkout stock holds (30 min payment window).
 * Schedule: GET/POST /api/cron/release-checkout-holds with Authorization: Bearer $CRON_SECRET
 */
async function run(request: Request) {
  const auth = authorizeCronRequest(request);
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
