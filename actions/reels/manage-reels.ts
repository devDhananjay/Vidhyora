"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { isPlatformAdmin } from "@/lib/roles";
import type { ActionResult } from "@/lib/utils";

export type ReelFeedItem = {
  id: string;
  slug: string;
  title: string;
  caption: string | null;
  videoUrl: string;
  thumbnailUrl: string | null;
  creatorName: string;
  likesCount: number;
  savesCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  products: Array<{
    id: string;
    variantId: string;
    slug: string;
    name: string;
    price: number;
    image: string | null;
  }>;
};

export async function getApprovedReels(): Promise<ReelFeedItem[]> {
  const session = await auth();

  const [reels, activeProducts] = await Promise.all([
    safeSchemaQuery(
      () =>
        prisma.reel.findMany({
          where: { status: "APPROVED" },
          orderBy: { createdAt: "desc" },
          take: 25,
          include: {
            creator: { select: { name: true } },
            seller: { select: { businessName: true } },
          },
        }),
      [],
    ),
    prisma.product.findMany({
      where: {
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        seller: { verificationStatus: "APPROVED" },
      },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: {
          where: { isActive: true },
          orderBy: { price: "asc" },
        },
        seller: { select: { businessName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);

  const productMap = new Map<string, ReelFeedItem["products"][number]>();
  for (const p of activeProducts) {
    const v = p.variants.find((vr) => vr.stock - vr.reservedStock > 0);
    if (!v) continue;
    const thumb =
      p.images.find((i) => i.kind !== "VIDEO")?.url || p.thumbnail || null;
    productMap.set(p.id, {
      id: p.id,
      variantId: v.id,
      slug: p.slug,
      name: p.name,
      price: Number(v.price),
      image: thumb,
    });
  }

  if (reels.length > 0) {
    const userInteractions =
      session?.user?.id
        ? await safeSchemaQuery(
            () =>
              prisma.reelInteraction.findMany({
                where: {
                  userId: session.user.id,
                  reelId: { in: reels.map((r) => r.id) },
                },
              }),
            [],
          )
        : [];
    const interactionMap = new Map(
      userInteractions.map((i) => [i.reelId, i]),
    );

    return reels.map((r) => {
      const ids = Array.isArray(r.productIds)
        ? r.productIds.filter((x): x is string => typeof x === "string")
        : [];
      const me = interactionMap.get(r.id);
      return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        caption: r.caption,
        videoUrl: r.videoUrl,
        thumbnailUrl: r.thumbnailUrl,
        creatorName: r.seller?.businessName || r.creator.name || "Vidyora Studio",
        likesCount: r.likesCount,
        savesCount: r.savesCount,
        likedByMe: Boolean(me?.liked),
        savedByMe: Boolean(me?.saved),
        products: ids
          .map((id) => productMap.get(id))
          .filter((x): x is NonNullable<typeof x> => Boolean(x)),
      };
    });
  }

  // Fallback to seller-uploaded real product videos already in catalogue
  const videoBacked: ReelFeedItem[] = [];
  for (const p of activeProducts) {
    const videoSrc =
      p.videoUrl || p.images.find((i) => i.kind.toUpperCase() === "VIDEO")?.url;
    const prod = productMap.get(p.id);
    if (!videoSrc || !prod) continue;
    videoBacked.push({
      id: `product-video-${p.id}`,
      slug: p.slug,
      title: p.name,
      caption: p.shortDescription,
      videoUrl: videoSrc,
      thumbnailUrl: prod.image,
      creatorName: p.seller.businessName || "Vidyora Verified Seller",
      likesCount: 0,
      savesCount: 0,
      likedByMe: false,
      savedByMe: false,
      products: [prod],
    });
  }

  return videoBacked;
}

const createReelSchema = z.object({
  title: z.string().trim().min(3).max(100),
  caption: z.string().trim().max(400).optional(),
  videoUrl: z
    .string()
    .trim()
    .refine(
      (v) => v.startsWith("https://") || v.startsWith("/uploads/"),
      "Use an uploaded video or HTTPS video URL",
    ),
  thumbnailUrl: z.string().trim().optional(),
  productIds: z.array(z.string().min(1)).min(1).max(6),
});

export async function submitShoppableReel(
  rawInput: z.infer<typeof createReelSchema>,
): Promise<ActionResult<{ id: string; status: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const isSeller = session.user.role === "SELLER";
  const isAdmin = isPlatformAdmin(session.user.role);
  if (!isSeller && !isAdmin) {
    return {
      success: false,
      error: "Only verified sellers or admins can submit Reels for moderation",
    };
  }

  if (isSeller) {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { sellerId: session.user.id },
      select: { verificationStatus: true },
    });
    if (sellerProfile?.verificationStatus !== "APPROVED") {
      return { success: false, error: "Seller verification required to upload Reels" };
    }
  }

  const parsed = createReelSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid reel submission",
    };
  }

  const slug = `reel-${Date.now().toString(36)}`;
  const status = isAdmin ? "APPROVED" : "PENDING";

  try {
    const created = await prisma.reel.create({
      data: {
        slug,
        title: parsed.data.title,
        caption: parsed.data.caption || null,
        videoUrl: parsed.data.videoUrl,
        thumbnailUrl: parsed.data.thumbnailUrl || null,
        creatorId: session.user.id,
        sellerId: isSeller ? session.user.id : null,
        productIds: parsed.data.productIds,
        status,
      },
      select: { id: true, status: true },
    });

    revalidatePath("/reels");
    return { success: true, data: created };
  } catch (error) {
    console.error("submitShoppableReel error:", error);
    return { success: false, error: "Could not submit Reel" };
  }
}

export async function toggleReelEngagement(input: {
  reelId: string;
  field: "liked" | "saved";
}): Promise<ActionResult<{ liked: boolean; saved: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Sign in to like or save Reels" };
  }
  if (input.reelId.startsWith("product-video-")) {
    return { success: true, data: { liked: true, saved: false } };
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.reelInteraction.findUnique({
        where: {
          reelId_userId: { reelId: input.reelId, userId: session.user.id },
        },
      });
      const nextLiked =
        input.field === "liked" ? !(existing?.liked ?? false) : existing?.liked ?? false;
      const nextSaved =
        input.field === "saved" ? !(existing?.saved ?? false) : existing?.saved ?? false;

      await tx.reelInteraction.upsert({
        where: {
          reelId_userId: { reelId: input.reelId, userId: session.user.id },
        },
        create: {
          reelId: input.reelId,
          userId: session.user.id,
          liked: nextLiked,
          saved: nextSaved,
        },
        update: { liked: nextLiked, saved: nextSaved },
      });

      if (input.field === "liked") {
        await tx.reel.update({
          where: { id: input.reelId },
          data: {
            likesCount: { increment: nextLiked ? 1 : -1 },
          },
        });
      } else {
        await tx.reel.update({
          where: { id: input.reelId },
          data: {
            savesCount: { increment: nextSaved ? 1 : -1 },
          },
        });
      }

      return { liked: nextLiked, saved: nextSaved };
    });

    revalidatePath("/reels");
    return { success: true, data: outcome };
  } catch (error) {
    console.error("toggleReelEngagement error:", error);
    return { success: false, error: "Could not update Reel reaction" };
  }
}
