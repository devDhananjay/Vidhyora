"use server";

import { createHash } from "crypto";
import { auth } from "@/lib/auth";
import { getGuestCartToken } from "@/lib/cart/cart-session";
import {
  getCheckoutHoldOwner,
  releaseCheckoutHoldByRazorpayOrderId,
  releaseStaleCheckoutHolds,
} from "@/lib/orders/checkout-stock-hold";
import type { ActionResult } from "@/lib/utils";

/**
 * Release stock reserved for an abandoned / dismissed Razorpay checkout.
 * Only the authenticated user or matching guest checkout session can release a hold.
 */
export async function releaseCheckoutHold(
  razorpayOrderId: string,
): Promise<ActionResult<{ released: boolean }>> {
  try {
    const session = await auth();
    const id = razorpayOrderId?.trim();
    if (!id) {
      return { success: false, error: "Missing payment session" };
    }

    await releaseStaleCheckoutHolds({ onlyExpired: true });

    const hold = await getCheckoutHoldOwner(id);
    if (!hold || hold.releasedAt) {
      return { success: true, data: { released: false } };
    }

    let authorized = Boolean(session?.user?.id && hold.userId === session.user.id);
    if (!authorized) {
      const guestToken = await getGuestCartToken();
      if (guestToken && hold.snapshot?.guestTokenHash) {
        const guestHash = createHash("sha256").update(guestToken).digest("hex");
        authorized = guestHash === hold.snapshot.guestTokenHash;
      }
    }

    if (!authorized) {
      return { success: false, error: "Unauthorized" };
    }

    const released = await releaseCheckoutHoldByRazorpayOrderId(id);
    return { success: true, data: { released } };
  } catch (error) {
    console.error("releaseCheckoutHold error:", error);
    return { success: false, error: "Could not release stock hold" };
  }
}
