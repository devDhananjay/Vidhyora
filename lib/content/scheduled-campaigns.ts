import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";

export function getCouponCampaignWindows(codes: string[]) {
  if (!codes.length) return Promise.resolve([]);
  return safeSchemaQuery(() => prisma.scheduledCampaign.findMany({
    where: { couponCode: { in: codes, mode: "insensitive" } },
    select: { couponCode: true, startsAt: true, endsAt: true, isActive: true },
  }), []);
}

export function getLiveCampaignAnnouncements(now: Date) {
  return safeSchemaQuery(() => prisma.scheduledCampaign.findMany({
    where: { couponCode: null, isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { endsAt: "asc" },
    select: { id: true, title: true, description: true, endsAt: true },
  }), []);
}
