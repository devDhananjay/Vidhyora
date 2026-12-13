"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import { giftVoucherPrefix } from "@/lib/coupons/gift-vouchers";
import prisma from "@/lib/prisma";

export async function issueGiftVoucher(input: unknown) {
  const { user } = await requireSuperAdmin();
  const parsed = z.object({
    value: z.number().int().min(100).max(10000),
    validDays: z.number().int().min(30).max(365),
  }).safeParse(input);
  if (!parsed.success) return { error: "Enter ₹100–₹10,000 and a validity of 30–365 days." } as const;
  try {
    const now = new Date();
    const { value, validDays } = parsed.data;
    const code = giftVoucherPrefix + randomBytes(10).toString("hex").toUpperCase();
    const voucher = await prisma.$transaction(async (tx) => {
      const issued = await tx.coupon.create({
        data: {
          code, description: "Private VIDYORA gift voucher", discountType: "FIXED",
          discountValue: value, minimumOrderValue: value + 1, startDate: now,
          expiryDate: new Date(now.getTime() + validDays * 86_400_000),
          usageLimit: 1, perUserLimit: 1, isActive: true,
        },
        select: { id: true, code: true },
      });
      await tx.auditLog.create({
        data: { actorId: user.id, actorRole: user.role, action: "ISSUE_GIFT_VOUCHER",
          entityType: "Coupon", entityId: issued.id, metadata: { value, validDays } },
      });
      return issued;
    });
    revalidatePath("/admin/gift-vouchers");
    return { code: voucher.code } as const;
  } catch (error) {
    console.error("Gift voucher issuance failed", error instanceof Error ? error.name : "unknown error");
    return { error: "Could not issue the voucher." } as const;
  }
}
