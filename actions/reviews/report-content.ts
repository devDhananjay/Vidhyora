"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import type { ActionResult } from "@/lib/utils";

const reportSchema = z.object({
  targetType: z.enum(["REVIEW", "REEL", "COMMUNITY_LOOK", "QUESTION"]),
  targetId: z.string().min(1),
  reason: z
    .string()
    .trim()
    .min(5, "Please describe the issue (min 5 characters)")
    .max(500),
});

export async function reportContent(input: {
  targetType: "REVIEW" | "REEL" | "COMMUNITY_LOOK" | "QUESTION";
  targetId: string;
  reason: string;
}): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in to report content" };
  }

  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid report",
    };
  }

  try {
    const created = await prisma.contentReport.create({
      data: {
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        reporterId: session.user.id,
        reason: parsed.data.reason,
      },
      select: { id: true },
    });

    return { success: true, data: { id: created.id } };
  } catch (error) {
    console.error("reportContent error:", error);
    return { success: false, error: "Could not submit report right now" };
  }
}
