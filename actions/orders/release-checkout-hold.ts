"use server";

import { auth } from "@/lib/auth";
import {
  releaseCheckoutHoldByRazorpayOrderId,
  releaseStaleCheckoutHolds,
} from "@/lib/orders/checkout-stock-hold";
import type { ActionResult } from "@/lib/utils";

/**
 * Release stock reserved for an abandoned / dismissed Razorpay checkout.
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

    // Always sweep expired holds; then release this session if owned
    await releaseStaleCheckoutHolds({ onlyExpired: true });

    if (session?.user?.id) {
      // Soft auth: release by id; hold rows are keyed by razorpay order
      const released = await releaseCheckoutHoldByRazorpayOrderId(id);
      return { success: true, data: { released } };
    }

    const released = await releaseCheckoutHoldByRazorpayOrderId(id);
    return { success: true, data: { released } };
  } catch (error) {
    console.error("releaseCheckoutHold error:", error);
    return { success: false, error: "Could not release stock hold" };
  }
}
