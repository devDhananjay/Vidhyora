"use server";

import { isGiftVoucher } from "@/lib/coupons/gift-vouchers";
import { seasonalSchema } from "@/lib/catalog/seasonal";
import { availableSeasonalProducts } from "@/lib/catalog/get-seasonal";

import { revalidatePath } from "next/cache";
import { parseCampaignTime } from "@/lib/content/campaign-window";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-helpers";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

const DEFAULT_FLAG_KEYS: Array<{ key: string; description: string }> = [
  { key: "ai_stylist_vision", description: "Multimodal OpenAI/Gemini vision analysis in AI Stylist" },
  { key: "visual_search", description: "Visual jewellery photo search endpoint" },
  { key: "reels_feed", description: "Vidyora Shoppable Reels storefront feed" },
  { key: "bridal_studio", description: "Bridal Studio wedding planner & consultations" },
  { key: "loyalty_rewards", description: "Vidyora Rewards & Referral earning/redemption" },
];

export type AdminOperationsData = {
  flags: Array<{ key: string; enabled: boolean; description: string }>;
  campaigns: Array<{
    id: string;
    title: string;
    couponCode: string | null;
    startsAt: string;
    endsAt: string;
    isActive: boolean;
    liveNow: boolean;
  }>;
  pendingReels: Array<{
    id: string;
    title: string;
    creatorName: string;
    videoUrl: string;
    createdAt: string;
  }>;
  openReports: Array<{
    id: string;
    targetType: string;
    targetId: string;
    reason: string;
    createdAt: string;
  }>;
  deletionRequests: Array<{
    id: string;
    userEmail: string;
    reason: string | null;
    status: string;
    requestedAt: string;
  }>;
  analyticsCounts: Array<{ eventName: string; count: number }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    actorRole: string | null;
    createdAt: string;
  }>;
};

export async function getAdminOperationsSnapshot(): Promise<AdminOperationsData> {
  await requireAdmin();

  const [dbFlags, campaigns, pendingReels, openReports, deletionRequests, auditLogs] =
    await Promise.all([
      safeSchemaQuery(() => prisma.featureFlag.findMany(), []),
      safeSchemaQuery(
        () =>
          prisma.scheduledCampaign.findMany({
            orderBy: { startsAt: "desc" },
            take: 20,
          }),
        [],
      ),
      safeSchemaQuery(
        () =>
          prisma.reel.findMany({
            where: { status: "PENDING" },
            orderBy: { createdAt: "desc" },
            include: { creator: { select: { name: true, email: true } } },
            take: 20,
          }),
        [],
      ),
      safeSchemaQuery(
        () =>
          prisma.contentReport.findMany({
            where: { status: "OPEN" },
            orderBy: { createdAt: "desc" },
            take: 20,
          }),
        [],
      ),
      safeSchemaQuery(
        () =>
          prisma.accountDeletionRequest.findMany({
            where: { status: "PENDING" },
            orderBy: { requestedAt: "desc" },
            include: { user: { select: { email: true } } },
            take: 20,
          }),
        [],
      ),
      safeSchemaQuery(
        () =>
          prisma.auditLog.findMany({
            orderBy: { createdAt: "desc" },
            take: 25,
          }),
        [],
      ),
    ]);

  const flagMap = new Map(dbFlags.map((f) => [f.key, f.enabled]));
  const flags = DEFAULT_FLAG_KEYS.map((d) => ({
    key: d.key,
    enabled: flagMap.get(d.key) ?? true,
    description: d.description,
  }));

  const recentEvents = await safeSchemaQuery(
    () =>
      prisma.analyticsEvent.findMany({
        select: { eventName: true },
        orderBy: { createdAt: "desc" },
        take: 1000,
      }),
    [],
  );

  const eventCountMap = new Map<string, number>();
  for (const ev of recentEvents) {
    eventCountMap.set(ev.eventName, (eventCountMap.get(ev.eventName) ?? 0) + 1);
  }
  const groupedEvents = Array.from(eventCountMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);

  const now = Date.now();
  return {
    flags,
    campaigns: campaigns.map((c) => {
      const startMs = c.startsAt.getTime();
      const endMs = c.endsAt.getTime();
      return {
        id: c.id,
        title: c.title,
        couponCode: c.couponCode,
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        isActive: c.isActive,
        liveNow: c.isActive && startMs <= now && now <= endMs,
      };
    }),
    pendingReels: pendingReels.map((r) => ({
      id: r.id,
      title: r.title,
      creatorName: r.creator.name || r.creator.email,
      videoUrl: r.videoUrl,
      createdAt: r.createdAt.toISOString(),
    })),
    openReports: openReports.map((rep) => ({
      id: rep.id,
      targetType: rep.targetType,
      targetId: rep.targetId,
      reason: rep.reason,
      createdAt: rep.createdAt.toISOString(),
    })),
    deletionRequests: deletionRequests.map((req) => ({
      id: req.id,
      userEmail: req.user.email,
      reason: req.reason,
      status: req.status,
      requestedAt: req.requestedAt.toISOString(),
    })),
    analyticsCounts: groupedEvents.map(([eventName, count]) => ({
      eventName,
      count,
    })),
    auditLogs: auditLogs.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      actorRole: a.actorRole,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function toggleFeatureFlag(
  key: string,
  enabled: boolean,
): Promise<ActionResult<{ enabled: boolean }>> {
  const session = await requireAdmin();
  try {
    await prisma.featureFlag.upsert({
      where: { key },
      create: { key, enabled, updatedById: session.user.id },
      update: { enabled, updatedById: session.user.id },
    });
    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: `FEATURE_FLAG_${enabled ? "ENABLED" : "DISABLED"}`,
        entityType: "FeatureFlag",
        entityId: key,
      },
    });
    revalidatePath("/admin/operations");
    return { success: true, data: { enabled } };
  } catch (error) {
    console.error("toggleFeatureFlag error:", error);
    return { success: false, error: "Could not update feature flag" };
  }
}

const campaignSchema = z.object({
  seasonal: seasonalSchema.optional(),
  title: z.string().trim().min(3).max(100),
  couponCode: z.string().trim().max(30).optional(),
  startsAt: z.string().min(4),
  endsAt: z.string().min(4),
});

export async function createScheduledCampaign(
  rawInput: z.infer<typeof campaignSchema>,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireAdmin();
  const parsed = campaignSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false, error: "Invalid campaign window" };
  }

  const startsAt = parseCampaignTime(parsed.data.startsAt);
  const endsAt = parseCampaignTime(parsed.data.endsAt);
  if (!startsAt || !endsAt || endsAt <= startsAt) {
    return { success: false, error: "End date must be after start date" };
  }

  try {
    const couponCode = parsed.data.couponCode?.toUpperCase() || null;
    if (couponCode && isGiftVoucher(couponCode)) return { success: false, error: "Private gift vouchers cannot be attached to public campaigns." };
    if (couponCode && !await prisma.coupon.findUnique({ where: { code: couponCode }, select: { id: true } })) {
      return { success: false, error: "Create this coupon in Coupons before scheduling it" };
    }
    const seasonal = parsed.data.seasonal;
    if (seasonal && await prisma.product.count({
      where: { ...availableSeasonalProducts, slug: { in: seasonal.productSlugs } },
    }) !== seasonal.productSlugs.length) {
      return { success: false, error: "Use only active product slugs with available stock." };
    }
    const created = await prisma.scheduledCampaign.create({
      data: {
        title: parsed.data.title,
        couponCode,
        ...(seasonal ? { seasonalCollection: seasonal, targetUrl: `/festivals/${seasonal.slug}` } : {}),
        startsAt,
        endsAt,
        isActive: true,
        createdById: session.user.id,
      },
      select: { id: true },
    });
    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "CREATE_SCHEDULED_CAMPAIGN",
        entityType: "ScheduledCampaign",
        entityId: created.id,
      },
    });
    revalidatePath("/admin/operations");
    revalidatePath("/offers");
    revalidatePath("/festivals");
    if (seasonal) revalidatePath(`/festivals/${seasonal.slug}`);
    return { success: true, data: created };
  } catch (error) {
    console.error("createScheduledCampaign error:", error);
    return { success: false, error: "Failed to schedule campaign" };
  }
}

export async function moderateReelStatus(
  reelId: string,
  status: "APPROVED" | "REJECTED",
): Promise<ActionResult<{ status: string }>> {
  const session = await requireAdmin();
  try {
    await prisma.reel.update({
      where: { id: reelId },
      data: { status },
    });
    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: `MODERATE_REEL_${status}`,
        entityType: "Reel",
        entityId: reelId,
      },
    });
    revalidatePath("/admin/operations");
    revalidatePath("/reels");
    return { success: true, data: { status } };
  } catch (error) {
    console.error("moderateReelStatus error:", error);
    return { success: false, error: "Could not moderate reel" };
  }
}

export async function resolveContentReport(
  reportId: string,
): Promise<ActionResult<{ resolved: boolean }>> {
  const session = await requireAdmin();
  try {
    await prisma.contentReport.update({
      where: { id: reportId },
      data: { status: "RESOLVED" },
    });
    await prisma.auditLog.create({
      data: {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "RESOLVE_CONTENT_REPORT",
        entityType: "ContentReport",
        entityId: reportId,
      },
    });
    revalidatePath("/admin/operations");
    return { success: true, data: { resolved: true } };
  } catch (error) {
    console.error("resolveContentReport error:", error);
    return { success: false, error: "Could not resolve report" };
  }
}

export async function processAccountDeletionRequest(
  requestId: string,
  decision: "COMPLETED" | "REJECTED",
): Promise<ActionResult<{ status: string }>> {
  const session = await requireAdmin();

  try {
    const req = await prisma.accountDeletionRequest.findUnique({
      where: { id: requestId },
      select: { id: true, userId: true, status: true },
    });

    if (!req || req.status !== "PENDING") {
      return { success: false, error: "Pending deletion request not found" };
    }

    await prisma.$transaction(async (tx) => {
      await tx.accountDeletionRequest.update({
        where: { id: req.id },
        data: {
          status: decision,
          processedAt: new Date(),
          processedById: session.user.id,
        },
      });

      if (decision === "COMPLETED") {
        await tx.user.update({
          where: { id: req.userId },
          data: {
            isActive: false,
            name: "Deleted User",
            phone: null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: `ACCOUNT_DELETION_${decision}`,
          entityType: "AccountDeletionRequest",
          entityId: req.id,
          metadata: { targetUserId: req.userId },
        },
      });
    });

    revalidatePath("/admin/operations");
    return { success: true, data: { status: decision } };
  } catch (error) {
    console.error("processAccountDeletionRequest error:", error);
    return { success: false, error: "Could not process deletion request" };
  }
}
