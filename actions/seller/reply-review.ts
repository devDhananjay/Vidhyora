"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isPlatformAdmin } from "@/lib/roles";
import type { ActionResult } from "@/lib/utils";

const replySchema = z.object({
  reviewId: z.string().min(1),
  body: z
    .string()
    .trim()
    .min(3, "Reply must be at least 3 characters")
    .max(800, "Reply must be under 800 characters"),
});

export async function replyToReview(input: {
  reviewId: string;
  body: string;
}): Promise<ActionResult<{ id: string; body: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const parsed = replySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid reply",
    };
  }

  try {
    const review = await prisma.review.findUnique({
      where: { id: parsed.data.reviewId },
      include: {
        product: { select: { sellerId: true, slug: true } },
      },
    });

    if (!review) {
      return { success: false, error: "Review not found" };
    }

    const canReply =
      review.product.sellerId === session.user.id ||
      isPlatformAdmin(session.user.role);

    if (!canReply) {
      return {
        success: false,
        error: "You can only reply to reviews on your own products",
      };
    }

    const saved = await prisma.reviewReply.upsert({
      where: { reviewId: review.id },
      create: {
        reviewId: review.id,
        sellerUserId: session.user.id,
        body: parsed.data.body,
      },
      update: {
        sellerUserId: session.user.id,
        body: parsed.data.body,
      },
    });

    revalidatePath(`/products/${review.product.slug}`);

    return {
      success: true,
      data: { id: saved.id, body: saved.body },
    };
  } catch (error) {
    console.error("replyToReview error:", error);
    return { success: false, error: "Could not save reply" };
  }
}
