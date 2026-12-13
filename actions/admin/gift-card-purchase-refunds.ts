"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import {
  GiftCardRefundError, reconcileGiftCardPurchase, requestGiftCardPurchaseRefund, submitGiftCardPurchaseRefund,
} from "@/lib/gifting/gift-card-purchase-refunds";

type FormState = { message?: string; error?: string };

const id = z.string().min(1).max(128).regex(/^[\w-]+$/);
const input = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("request"), cardId: id, amount: z.string().regex(/^\d{1,4}(?:\.\d{1,2})?$/) }),
  z.object({ intent: z.literal("refresh"), cardId: id }),
  z.object({ intent: z.literal("resume"), cardId: id, requestId: z.string().uuid() }),
]);

export async function manageGiftCardPurchaseRefund(_previous: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireSuperAdmin();
  const parsed = input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a valid gift card and refund amount." };

  try {
    const data = parsed.data;
    if (data.intent === "refresh") {
      await reconcileGiftCardPurchase(data.cardId);
      return { message: "Gift card refund status refreshed from Razorpay." };
    }
    const request = data.intent === "request"
      ? await requestGiftCardPurchaseRefund(data.cardId, Math.round(Number(data.amount) * 100), user)
      : await submitGiftCardPurchaseRefund(data.cardId, data.requestId);

    if (request.status === "REJECTED" || request.status === "FAILED" || request.providerError) {
      return { error: request.providerError ?? "Razorpay marked the refund as failed." };
    }
    return { message: request.status === "PROCESSED" ? "Razorpay processed the refund." : "Refund request saved. Check its provider status before issuing another refund." };
  } catch (error) {
    if (error instanceof GiftCardRefundError) return { error: error.message };
    console.error("Gift card refund action failed", error instanceof Error ? error.name : "unknown");
    return { error: "Could not confirm the refund with Razorpay. Check the existing request before trying again." };
  } finally {
    revalidatePath("/admin/gift-card-refunds");
    revalidatePath("/gift-cards");
    revalidatePath("/checkout");
  }
}
