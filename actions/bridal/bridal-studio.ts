"use server";

import { getRequestIp, rateLimit } from "@/lib/security/rate-limit";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

export type BridalProductOption = {
  id: string;
  variantId: string;
  slug: string;
  name: string;
  categoryName: string;
  price: number;
  image: string | null;
};

export type BridalEventItem = {
  id: string;
  eventType: string;
  title: string;
  eventDate: string | null;
  allocatedBudget: number;
  outfitNotes: string | null;
  productIds: string[];
};

export type BridalStudioView = {
  profile: {
    id: string;
    shareCode: string;
    brideName: string;
    partnerName: string | null;
    weddingDate: string | null;
    region: string | null;
    totalBudget: number;
    notes: string | null;
  } | null;
  events: BridalEventItem[];
  catalogue: BridalProductOption[];
  isOwner: boolean;
};

const DEFAULT_EVENTS = [
  { eventType: "HALDI", title: "Haldi Ceremony", pct: 0.1 },
  { eventType: "MEHENDI", title: "Mehendi", pct: 0.15 },
  { eventType: "SANGEET", title: "Sangeet & Cocktail", pct: 0.2 },
  { eventType: "ENGAGEMENT", title: "Engagement", pct: 0.15 },
  { eventType: "WEDDING", title: "Wedding Pheras", pct: 0.3 },
  { eventType: "RECEPTION", title: "Reception", pct: 0.1 },
];

export async function getBridalStudioData(
  shareCode?: string,
): Promise<BridalStudioView> {
  const session = await auth();

  const products = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      approvalStatus: "APPROVED",
      seller: { verificationStatus: "APPROVED" },
    },
    include: {
      category: { select: { name: true } },
      images: {
        where: { kind: { not: "VIDEO" } },
        orderBy: { sortOrder: "asc" },
        take: 1,
      },
      variants: {
        where: { isActive: true },
        orderBy: { price: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  const catalogue: BridalProductOption[] = [];
  for (const p of products) {
    const v = p.variants.find((vr) => vr.stock - vr.reservedStock > 0);
    if (!v) continue;
    catalogue.push({
      id: p.id,
      variantId: v.id,
      slug: p.slug,
      name: p.name,
      categoryName: p.category.name,
      price: Number(v.price),
      image: p.images[0]?.url || p.thumbnail || null,
    });
  }

  const profile = await safeSchemaQuery(async () => {
    if (shareCode?.trim()) {
      return prisma.bridalProfile.findUnique({
        where: { shareCode: shareCode.trim() },
        include: { events: { orderBy: { sortOrder: "asc" } } },
      });
    }
    if (!session?.user?.id) return null;
    return prisma.bridalProfile.findFirst({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      include: { events: { orderBy: { sortOrder: "asc" } } },
    });
  }, null);

  if (!profile) {
    return {
      profile: null,
      events: [],
      catalogue,
      isOwner: Boolean(session?.user?.id),
    };
  }

  return {
    profile: {
      id: profile.id,
      shareCode: profile.shareCode,
      brideName: profile.brideName,
      partnerName: profile.partnerName,
      weddingDate: profile.weddingDate
        ? profile.weddingDate.toISOString().slice(0, 10)
        : null,
      region: profile.region,
      totalBudget: Number(profile.totalBudget),
      notes: profile.notes,
    },
    events: profile.events.map((ev) => ({
      id: ev.id,
      eventType: ev.eventType,
      title: ev.title,
      eventDate: ev.eventDate ? ev.eventDate.toISOString().slice(0, 10) : null,
      allocatedBudget: Number(ev.allocatedBudget),
      outfitNotes: ev.outfitNotes,
      productIds: Array.isArray(ev.productIds)
        ? ev.productIds.filter((x): x is string => typeof x === "string")
        : [],
    })),
    catalogue,
    isOwner: Boolean(session?.user?.id && session.user.id === profile.userId),
  };
}

const profileSchema = z.object({
  brideName: z.string().trim().min(2).max(80),
  partnerName: z.string().trim().max(80).optional(),
  weddingDate: z.string().optional(),
  region: z.string().trim().max(50).optional(),
  totalBudget: z.number().finite().min(1000).max(5000000),
  notes: z.string().trim().max(500).optional(),
});

export async function saveBridalProfile(
  rawInput: z.infer<typeof profileSchema>,
): Promise<ActionResult<{ id: string; shareCode: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in to save your Bridal Profile" };
  }

  const parsed = profileSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid wedding profile details",
    };
  }

  try {
    const existing = await prisma.bridalProfile.findFirst({
      where: { userId: session.user.id },
      select: { id: true, shareCode: true },
    });

    if (existing) {
      await prisma.bridalProfile.update({
        where: { id: existing.id },
        data: {
          brideName: parsed.data.brideName,
          partnerName: parsed.data.partnerName || null,
          weddingDate: parsed.data.weddingDate
            ? new Date(parsed.data.weddingDate)
            : null,
          region: parsed.data.region || null,
          totalBudget: parsed.data.totalBudget,
          notes: parsed.data.notes || null,
        },
      });
      revalidatePath("/bridal-studio");
      return { success: true, data: existing };
    }

    const shareCode = `BRIDE-${randomBytes(3).toString("hex").toUpperCase()}`;
    const created = await prisma.bridalProfile.create({
      data: {
        userId: session.user.id,
        shareCode,
        brideName: parsed.data.brideName,
        partnerName: parsed.data.partnerName || null,
        weddingDate: parsed.data.weddingDate
          ? new Date(parsed.data.weddingDate)
          : null,
        region: parsed.data.region || null,
        totalBudget: parsed.data.totalBudget,
        notes: parsed.data.notes || null,
        events: {
          create: DEFAULT_EVENTS.map((ev, idx) => ({
            eventType: ev.eventType,
            title: ev.title,
            allocatedBudget: Math.round(parsed.data.totalBudget * ev.pct),
            productIds: [],
            sortOrder: idx,
          })),
        },
      },
      select: { id: true, shareCode: true },
    });

    revalidatePath("/bridal-studio");
    revalidatePath("/admin/consultations");
    return { success: true, data: created };
  } catch (error) {
    console.error("saveBridalProfile error:", error);
    return { success: false, error: "Could not save Bridal Profile right now" };
  }
}

export async function toggleBridalEventProduct(input: {
  eventId: string;
  productId: string;
  outfitNotes?: string;
}): Promise<ActionResult<{ productIds: string[] }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in" };
  }

  try {
    const ev = await prisma.bridalEvent.findUnique({
      where: { id: input.eventId },
      include: { profile: { select: { userId: true } } },
    });

    if (!ev || ev.profile.userId !== session.user.id) {
      return { success: false, error: "Event not found" };
    }

    const current = Array.isArray(ev.productIds)
      ? ev.productIds.filter((x): x is string => typeof x === "string")
      : [];

    const next = current.includes(input.productId)
      ? current.filter((x) => x !== input.productId)
      : [...current, input.productId];

    await prisma.bridalEvent.update({
      where: { id: ev.id },
      data: {
        productIds: next,
        ...(input.outfitNotes !== undefined
          ? { outfitNotes: input.outfitNotes }
          : {}),
      },
    });

    revalidatePath("/bridal-studio");
    return { success: true, data: { productIds: next } };
  } catch (error) {
    console.error("toggleBridalEventProduct error:", error);
    return { success: false, error: "Could not update moodboard" };
  }
}

const consultSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  phone: z.string().trim().min(10).max(15),
  preferredDate: z.string().min(4),
  notes: z.string().trim().max(400).optional(),
  profileId: z.string().optional(),
});

export async function bookBridalConsultation(
  rawInput: z.infer<typeof consultSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = consultSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid consultation request",
    };
  }

  const session = await auth();
  if (!rateLimit(`bridal-consultation:${session?.user?.id ?? await getRequestIp()}`, 5, 60 * 60_000).ok) {
    return { success: false, error: "Please wait before requesting another consultation." };
  }
  const preferredDate = new Date(parsed.data.preferredDate);
  if (!Number.isFinite(preferredDate.getTime())) return { success: false, error: "Choose a valid consultation date." };

  try {
    const profileId = parsed.data.profileId;
    if (profileId && (!session?.user?.id || !await prisma.bridalProfile.findFirst({
      where: { id: profileId, userId: session.user.id }, select: { id: true },
    }))) {
      return { success: false, error: "This bridal profile is unavailable." };
    }
    const created = await prisma.bridalConsultation.create({
      data: {
        profileId: parsed.data.profileId || null,
        userId: session?.user?.id ?? null,
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        preferredDate,
        notes: parsed.data.notes || null,
      },
      select: { id: true },
    });

    revalidatePath("/bridal-studio");
    return { success: true, data: created };
  } catch (error) {
    console.error("bookBridalConsultation error:", error);
    return { success: false, error: "Could not schedule consultation" };
  }
}
