"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { activeVariantQuantity, lockCart } from "@/lib/cart/cart-lines";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { isPlatformAdmin } from "@/lib/roles";
import { getOrCreateCartSession } from "@/lib/cart/cart-session";
import type { ActionResult } from "@/lib/utils";

export type CustomizationSpecView = {
  productId: string;
  allowEngraving: boolean;
  maxEngravingChars: number;
  allowInitials: boolean;
  allowBirthstone: boolean;
  allowChainLength: boolean;
  chainLengths: string[];
  finishes: string[];
  extraPrice: number;
  leadTimeDays: number;
  nonReturnable: boolean;
};

export async function getProductCustomizationSpec(
  productId: string,
): Promise<CustomizationSpecView | null> {
  return safeSchemaQuery(async () => {
    const spec = await prisma.customizationSpec.findUnique({
      where: { productId },
    });
    if (!spec) return null;
    if (
      !spec.allowEngraving &&
      !spec.allowInitials &&
      !spec.allowBirthstone &&
      !spec.allowChainLength &&
      !(Array.isArray(spec.finishes) && spec.finishes.length)
    ) {
      return null;
    }

    return {
      productId: spec.productId,
      allowEngraving: spec.allowEngraving,
      maxEngravingChars: spec.maxEngravingChars,
      allowInitials: spec.allowInitials,
      allowBirthstone: spec.allowBirthstone,
      allowChainLength: spec.allowChainLength,
      chainLengths: Array.isArray(spec.chainLengths)
        ? spec.chainLengths.filter((x): x is string => typeof x === "string")
        : [],
      finishes: Array.isArray(spec.finishes)
        ? spec.finishes.filter((x): x is string => typeof x === "string")
        : [],
      extraPrice: Number(spec.extraPrice),
      leadTimeDays: spec.leadTimeDays,
      nonReturnable: spec.nonReturnable,
    };
  }, null);
}

const addCustomSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  engravingText: z.string().trim().max(40).optional(),
  initials: z.string().trim().max(6).optional(),
  birthstone: z.string().trim().max(30).optional(),
  chainLength: z.string().trim().max(25).optional(),
  finish: z.string().trim().max(40).optional(),
});

export async function addCustomizedToCart(
  rawInput: z.infer<typeof addCustomSchema>,
): Promise<ActionResult<{ cartItemId: string }>> {
  const parsed = addCustomSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid customization options",
    };
  }

  const d = parsed.data;

  try {
    const [variant, spec] = await Promise.all([
      prisma.productVariant.findUnique({
        where: { id: d.variantId },
        include: {
          product: {
            select: {
              id: true,
              status: true,
              approvalStatus: true,
              seller: { select: { verificationStatus: true } },
            },
          },
        },
      }),
      prisma.customizationSpec.findUnique({
        where: { productId: d.productId },
      }),
    ]);

    if (
      !variant ||
      !variant.isActive ||
      variant.productId !== d.productId ||
      variant.product.status !== "ACTIVE" ||
      variant.product.approvalStatus !== "APPROVED" ||
      variant.product.seller.verificationStatus !== "APPROVED"
    ) {
      return { success: false, error: "Product variant is unavailable" };
    }

    if (!spec) {
      return {
        success: false,
        error: "Personalization is not configured for this product",
      };
    }

    if (d.engravingText && !spec.allowEngraving) {
      return { success: false, error: "Engraving is not supported on this piece" };
    }
    if (d.engravingText && d.engravingText.length > spec.maxEngravingChars) {
      return {
        success: false,
        error: `Engraving cannot exceed ${spec.maxEngravingChars} characters`,
      };
    }
    if (d.initials && !spec.allowInitials) {
      return { success: false, error: "Initials are not supported on this piece" };
    }
    if (d.birthstone && !spec.allowBirthstone) {
      return { success: false, error: "Birthstone selection is not supported" };
    }
    if (d.chainLength && (!spec.allowChainLength || !Array.isArray(spec.chainLengths) || !spec.chainLengths.includes(d.chainLength))) {
      return { success: false, error: "Custom chain length is not supported" };
    }

    if (d.finish && (!Array.isArray(spec.finishes) || !spec.finishes.includes(d.finish))) {
      return { success: false, error: "This finish is not available for the product" };
    }

    const avail = variant.stock - variant.reservedStock;
    if (avail < 1) {
      return { success: false, error: "Selected variant is out of stock" };
    }

    const summaryParts: string[] = [];
    if (d.engravingText) summaryParts.push(`Engraving: "${d.engravingText}"`);
    if (d.initials) summaryParts.push(`Initials: ${d.initials.toUpperCase()}`);
    if (d.birthstone) summaryParts.push(`Birthstone: ${d.birthstone}`);
    if (d.chainLength) summaryParts.push(`Length: ${d.chainLength}`);
    if (d.finish) summaryParts.push(`Finish: ${d.finish}`);

    if (summaryParts.length === 0) {
      return { success: false, error: "Select at least one customization option" };
    }

    const { cartId } = await getOrCreateCartSession();
    const specSummary = summaryParts.join(" · ");

    const cartItem = await prisma.$transaction(async (tx) => {
      await lockCart(tx, cartId);
      const quantity = await activeVariantQuantity(tx, cartId, variant.id);
      if (quantity >= avail) return null;
      return tx.cartItem.create({
        data: {
          cartId,
          productId: d.productId,
          variantId: variant.id,
          lineKey: `personal:${randomUUID()}`,
          customization: {
            create: { specSummary, extraPrice: spec.extraPrice, customData: d },
          },
        },
        select: { id: true },
      });
    });
    if (!cartItem) return { success: false, error: "There isn't enough stock for another item in your cart" };

    revalidatePath("/cart");
    return { success: true, data: { cartItemId: cartItem.id } };
  } catch (error) {
    console.error("addCustomizedToCart error:", error);
    return { success: false, error: "Could not save personalized item" };
  }
}

const saveSpecSchema = z.object({
  productId: z.string().min(1),
  allowEngraving: z.boolean(),
  maxEngravingChars: z.number().int().min(1).max(40),
  allowInitials: z.boolean(),
  allowBirthstone: z.boolean(),
  allowChainLength: z.boolean(),
  chainLengths: z.array(z.string()),
  finishes: z.array(z.string()),
  extraPrice: z.number().min(0),
  leadTimeDays: z.number().int().min(1).max(60),
  nonReturnable: z.boolean(),
});

export async function saveProductCustomizationSpec(
  rawInput: z.infer<typeof saveSpecSchema>,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }
  const parsed = saveSpecSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false, error: "Invalid customization specification" };
  }
  const data = parsed.data;

  const product = await prisma.product.findUnique({
    where: { id: data.productId },
    select: { id: true, sellerId: true, slug: true },
  });
  if (!product) return { success: false, error: "Product not found" };

  const canManage =
    product.sellerId === session.user.id || isPlatformAdmin(session.user.role);
  if (!canManage) return { success: false, error: "Forbidden" };

  const saved = await prisma.customizationSpec.upsert({
    where: { productId: product.id },
    create: {
      ...data,
    },
    update: {
      ...data,
    },
    select: { id: true },
  });

  revalidatePath(`/products/${product.slug}`);
  return { success: true, data: saved };
}
