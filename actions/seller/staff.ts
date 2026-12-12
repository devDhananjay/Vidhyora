"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { requireSeller } from "@/lib/auth-helpers";
import type { ActionResult } from "@/lib/utils";

export type SellerStaffRow = {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
};

export async function getSellerStaff(): Promise<SellerStaffRow[]> {
  const session = await requireSeller();

  return safeSchemaQuery(async () => {
    const rows = await prisma.sellerStaff.findMany({
      where: { sellerId: session.user.id },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { name: true, email: true } } },
    });

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      name: r.user.name,
      email: r.user.email,
      role: r.role,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
    }));
  }, []);
}

const inviteSchema = z.object({
  email: z.string().trim().email("Enter a valid registered user email"),
  role: z.enum(["CATALOGUE", "FULFILLMENT", "MANAGER"]),
});

export async function addSellerStaffMember(
  rawInput: z.infer<typeof inviteSchema>,
): Promise<ActionResult<SellerStaffRow>> {
  const session = await requireSeller();
  const parsed = inviteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid staff invite",
    };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return {
        success: false,
        error: "No active registered account found for that email.",
      };
    }

    if (user.id === session.user.id) {
      return {
        success: false,
        error: "You are already the owner of this seller store.",
      };
    }

    const saved = await prisma.sellerStaff.upsert({
      where: {
        sellerId_userId: { sellerId: session.user.id, userId: user.id },
      },
      create: {
        sellerId: session.user.id,
        userId: user.id,
        role: parsed.data.role,
        isActive: true,
        invitedById: session.user.id,
      },
      update: {
        role: parsed.data.role,
        isActive: true,
      },
    });

    revalidatePath("/seller/staff");
    return {
      success: true,
      data: {
        id: saved.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        role: saved.role,
        isActive: saved.isActive,
        createdAt: saved.createdAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("addSellerStaffMember error:", error);
    return { success: false, error: "Could not add staff member" };
  }
}

export async function toggleSellerStaffStatus(
  staffId: string,
  isActive: boolean,
): Promise<ActionResult<{ isActive: boolean }>> {
  const session = await requireSeller();
  try {
    await prisma.sellerStaff.updateMany({
      where: { id: staffId, sellerId: session.user.id },
      data: { isActive },
    });
    revalidatePath("/seller/staff");
    return { success: true, data: { isActive } };
  } catch (error) {
    console.error("toggleSellerStaffStatus error:", error);
    return { success: false, error: "Failed to update staff status" };
  }
}
