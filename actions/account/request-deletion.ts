"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

export type DeletionRequestState = {
  id: string;
  status: string;
  reason: string | null;
  requestedAt: string;
} | null;

const reasonSchema = z
  .string()
  .trim()
  .max(500, "Reason must be under 500 characters")
  .optional();

export async function getMyDeletionRequest(): Promise<DeletionRequestState> {
  const session = await auth();
  if (!session?.user?.id) return null;

  return safeSchemaQuery(async () => {
    const row = await prisma.accountDeletionRequest.findFirst({
      where: {
        userId: session.user.id,
        status: { in: ["PENDING", "IN_REVIEW"] },
      },
      orderBy: { requestedAt: "desc" },
    });

    if (!row) return null;
    return {
      id: row.id,
      status: row.status,
      reason: row.reason,
      requestedAt: row.requestedAt.toISOString(),
    };
  }, null);
}

export async function requestAccountDeletion(
  reason?: string,
): Promise<ActionResult<NonNullable<DeletionRequestState>>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid input",
    };
  }

  try {
    const existing = await prisma.accountDeletionRequest.findFirst({
      where: { userId: session.user.id, status: "PENDING" },
    });

    if (existing) {
      return {
        success: true,
        data: {
          id: existing.id,
          status: existing.status,
          reason: existing.reason,
          requestedAt: existing.requestedAt.toISOString(),
        },
      };
    }

    const created = await prisma.accountDeletionRequest.create({
      data: {
        userId: session.user.id,
        reason: parsed.data || null,
        status: "PENDING",
      },
    });

    revalidatePath("/account");
    return {
      success: true,
      data: {
        id: created.id,
        status: created.status,
        reason: created.reason,
        requestedAt: created.requestedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("requestAccountDeletion error:", error);
    return {
      success: false,
      error: "Unable to submit account deletion request right now",
    };
  }
}

export async function cancelAccountDeletion(): Promise<ActionResult<{ cancelled: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    await prisma.accountDeletionRequest.updateMany({
      where: { userId: session.user.id, status: "PENDING" },
      data: { status: "CANCELLED", processedAt: new Date() },
    });
    revalidatePath("/account");
    return { success: true, data: { cancelled: true } };
  } catch (error) {
    console.error("cancelAccountDeletion error:", error);
    return { success: false, error: "Unable to cancel request right now" };
  }
}
