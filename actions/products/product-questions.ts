"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { isPlatformAdmin } from "@/lib/roles";
import type { ActionResult } from "@/lib/utils";

const askSchema = z.object({
  productId: z.string().min(1),
  question: z
    .string()
    .trim()
    .min(8, "Please write at least 8 characters")
    .max(500, "Question must be under 500 characters"),
});

const answerSchema = z.object({
  questionId: z.string().min(1),
  answer: z
    .string()
    .trim()
    .min(4, "Please provide a clear answer")
    .max(1000, "Answer must be under 1000 characters"),
});

export type ProductQuestionItem = {
  id: string;
  question: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
  askerName: string;
  answeredByRole: string | null;
};

export async function getProductQuestions(
  productId: string,
): Promise<ProductQuestionItem[]> {
  return safeSchemaQuery(async () => {
    const rows = await prisma.productQuestion.findMany({
      where: { productId, isPublished: true },
      orderBy: [{ answeredAt: "desc" }, { createdAt: "desc" }],
      take: 30,
      include: {
        user: { select: { name: true } },
        answeredBy: { select: { role: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      question: row.question,
      answer: row.answer,
      answeredAt: row.answeredAt ? row.answeredAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      askerName: row.user.name || "Vidyora Customer",
      answeredByRole: row.answeredBy?.role ?? null,
    }));
  }, []);
}

export async function askProductQuestion(input: {
  productId: string;
  question: string;
}): Promise<ActionResult<ProductQuestionItem>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in to ask a question" };
  }

  const parsed = askSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid question",
    };
  }

  const product = await prisma.product.findFirst({
    where: {
      id: parsed.data.productId,
      status: "ACTIVE",
      approvalStatus: "APPROVED",
    },
    select: { id: true, slug: true, sellerId: true, name: true },
  });

  if (!product) {
    return { success: false, error: "Product not found" };
  }

  try {
    const created = await prisma.productQuestion.create({
      data: {
        productId: product.id,
        userId: session.user.id,
        question: parsed.data.question,
      },
      include: {
        user: { select: { name: true } },
      },
    });

    // Notify seller best-effort
    await safeSchemaQuery(
      () =>
        prisma.notification.create({
          data: {
            userId: product.sellerId,
            type: "PRODUCT_QUESTION",
            title: "New customer question",
            body: `A customer asked about ${product.name}: "${parsed.data.question.slice(0, 100)}"`,
            href: `/products/${product.slug}#product-qa`,
          },
        }),
      null,
    );

    revalidatePath(`/products/${product.slug}`);

    return {
      success: true,
      data: {
        id: created.id,
        question: created.question,
        answer: null,
        answeredAt: null,
        createdAt: created.createdAt.toISOString(),
        askerName: created.user.name || "Vidyora Customer",
        answeredByRole: null,
      },
    };
  } catch (error) {
    console.error("askProductQuestion error:", error);
    return {
      success: false,
      error: "Could not submit your question right now",
    };
  }
}

export async function answerProductQuestion(input: {
  questionId: string;
  answer: string;
}): Promise<ActionResult<{ answer: string; answeredAt: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid answer",
    };
  }

  try {
    const row = await prisma.productQuestion.findUnique({
      where: { id: parsed.data.questionId },
      include: {
        product: { select: { sellerId: true, slug: true, name: true } },
      },
    });

    if (!row) {
      return { success: false, error: "Question not found" };
    }

    const canAnswer =
      row.product.sellerId === session.user.id ||
      isPlatformAdmin(session.user.role);

    if (!canAnswer) {
      return {
        success: false,
        error: "Only the product seller or Vidyora specialist can answer",
      };
    }

    const now = new Date();
    await prisma.productQuestion.update({
      where: { id: row.id },
      data: {
        answer: parsed.data.answer,
        answeredById: session.user.id,
        answeredAt: now,
      },
    });

    await safeSchemaQuery(
      () =>
        prisma.notification.create({
          data: {
            userId: row.userId,
            type: "QUESTION_ANSWERED",
            title: `Your question on ${row.product.name} was answered`,
            body: parsed.data.answer.slice(0, 140),
            href: `/products/${row.product.slug}#product-qa`,
          },
        }),
      null,
    );

    revalidatePath(`/products/${row.product.slug}`);

    return {
      success: true,
      data: { answer: parsed.data.answer, answeredAt: now.toISOString() },
    };
  } catch (error) {
    console.error("answerProductQuestion error:", error);
    return { success: false, error: "Could not save answer" };
  }
}
