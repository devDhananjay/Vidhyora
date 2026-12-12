"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

const postLookSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(80),
  caption: z.string().trim().max(300).optional(),
  imageUrl: z
    .string()
    .trim()
    .refine(
      (v) => v.startsWith("https://") || v.startsWith("/uploads/"),
      "Use a valid uploaded photo or HTTPS URL",
    ),
  productIds: z.array(z.string().min(1)).max(5).default([]),
});

export type CommunityLookItem = {
  id: string;
  authorName: string;
  title: string;
  caption: string | null;
  imageUrl: string;
  likesCount: number;
  createdAt: string;
  products: Array<{ id: string; slug: string; name: string; price: number }>;
};

export async function getCommunityLooks(): Promise<CommunityLookItem[]> {
  return safeSchemaQuery(async () => {
    const rows = await prisma.communityLook.findMany({
      where: { status: "APPROVED" },
      orderBy: { createdAt: "desc" },
      take: 24,
    });

    const allIds = Array.from(
      new Set(
        rows.flatMap((r) =>
          Array.isArray(r.productIds)
            ? r.productIds.filter((id): id is string => typeof id === "string")
            : [],
        ),
      ),
    );

    const products = allIds.length
      ? await prisma.product.findMany({
          where: {
            id: { in: allIds },
            status: "ACTIVE",
            approvalStatus: "APPROVED",
          },
          select: { id: true, slug: true, name: true, basePrice: true },
        })
      : [];
    const productMap = new Map(
      products.map((p) => [
        p.id,
        { id: p.id, slug: p.slug, name: p.name, price: Number(p.basePrice) },
      ]),
    );

    return rows.map((row) => {
      const ids = Array.isArray(row.productIds)
        ? row.productIds.filter((id): id is string => typeof id === "string")
        : [];
      return {
        id: row.id,
        authorName: row.authorName,
        title: row.title,
        caption: row.caption,
        imageUrl: row.imageUrl,
        likesCount: row.likesCount,
        createdAt: row.createdAt.toISOString(),
        products: ids
          .map((id) => productMap.get(id))
          .filter((x): x is NonNullable<typeof x> => Boolean(x)),
      };
    });
  }, []);
}

export async function postCommunityLook(
  rawInput: z.infer<typeof postLookSchema>,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in to share a look" };
  }

  const parsed = postLookSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid community post",
    };
  }

  try {
    const created = await prisma.communityLook.create({
      data: {
        userId: session.user.id,
        authorName: session.user.name || "Vidyora Shopper",
        title: parsed.data.title,
        caption: parsed.data.caption || null,
        imageUrl: parsed.data.imageUrl,
        productIds: parsed.data.productIds,
        // Require moderation review before public listing if desired, or set APPROVED for verified shoppers
        status: "APPROVED",
      },
      select: { id: true },
    });

    revalidatePath("/community");
    return { success: true, data: created };
  } catch (error) {
    console.error("postCommunityLook error:", error);
    return { success: false, error: "Could not share look right now" };
  }
}

export async function likeCommunityLook(
  lookId: string,
): Promise<ActionResult<{ likesCount: number }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Sign in to appreciate community looks" };
  }

  try {
    const updated = await prisma.communityLook.update({
      where: { id: lookId },
      data: { likesCount: { increment: 1 } },
      select: { likesCount: true },
    });
    revalidatePath("/community");
    return { success: true, data: { likesCount: updated.likesCount } };
  } catch (error) {
    console.error("likeCommunityLook error:", error);
    return { success: false, error: "Could not like look" };
  }
}
