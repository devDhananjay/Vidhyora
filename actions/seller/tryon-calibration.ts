"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { isPlatformAdmin } from "@/lib/roles";
import type { ActionResult } from "@/lib/utils";

const calibrationSchema = z.object({
  productId: z.string().min(1),
  jewelleryKind: z.enum(["earring", "necklace", "ring", "bangle", "nose"]),
  transparentImageUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || v.startsWith("https://") || v.startsWith("/uploads/"),
      "URL must be https:// or /uploads/",
    )
    .optional(),
  anchorX: z.number().min(0).max(1),
  anchorY: z.number().min(0).max(1),
  scale: z.number().min(0.2).max(3),
  rotationDeg: z.number().min(-180).max(180),
  isEligible: z.boolean(),
});

export type TryOnMirrorItem = {
  id: string;
  slug: string;
  name: string;
  price: number;
  image: string;
  jewelleryKind: "earring" | "necklace" | "ring" | "bangle" | "nose";
  variantId: string;
  availableStock: number;
  scale: number;
  rotationDeg: number;
};

function inferKind(name: string, category: string): "earring" | "necklace" | "ring" | "bangle" | "nose" {
  const hay = `${name} ${category}`.toLowerCase();
  if (/earring|jhumka|stud|hoop|drop|bali/.test(hay)) return "earring";
  if (/necklace|choker|pendant|chain|haar|mangalsutra/.test(hay)) return "necklace";
  if (/bangle|bracelet|kada|kangan/.test(hay)) return "bangle";
  if (/nose|nath/.test(hay)) return "nose";
  return "ring";
}

export async function getVirtualTryOnCatalogue(): Promise<TryOnMirrorItem[]> {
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
    take: 48,
    orderBy: { createdAt: "desc" },
  });

  const calibrations = await safeSchemaQuery(
    () =>
      prisma.tryOnCalibration.findMany({
        where: { productId: { in: products.map((p) => p.id) } },
      }),
    [],
  );
  const calMap = new Map(calibrations.map((c) => [c.productId, c]));

  const items: TryOnMirrorItem[] = [];
  for (const product of products) {
    const cal = calMap.get(product.id);
    if (cal && !cal.isEligible) continue;

    const variant = product.variants.find((v) => v.stock - v.reservedStock > 0);
    const image = cal?.transparentImageUrl || product.images[0]?.url || product.thumbnail;
    if (!variant || !image) continue;

    const kind =
      (cal?.jewelleryKind as TryOnMirrorItem["jewelleryKind"] | undefined) ||
      inferKind(product.name, product.category.name);

    items.push({
      id: product.id,
      slug: product.slug,
      name: product.name,
      price: Number(variant.price),
      image,
      jewelleryKind: kind,
      variantId: variant.id,
      availableStock: variant.stock - variant.reservedStock,
      scale: cal?.scale ?? 1.0,
      rotationDeg: cal?.rotationDeg ?? 0,
    });
  }

  return items;
}

export async function saveTryOnCalibration(
  rawInput: z.infer<typeof calibrationSchema>,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const parsed = calibrationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid calibration settings",
    };
  }

  try {
    const product = await prisma.product.findUnique({
      where: { id: parsed.data.productId },
      select: { id: true, sellerId: true, slug: true },
    });

    if (!product) {
      return { success: false, error: "Product not found" };
    }

    const canEdit =
      product.sellerId === session.user.id || isPlatformAdmin(session.user.role);
    if (!canEdit) {
      return { success: false, error: "Forbidden" };
    }

    const saved = await prisma.tryOnCalibration.upsert({
      where: { productId: product.id },
      create: {
        productId: product.id,
        jewelleryKind: parsed.data.jewelleryKind,
        transparentImageUrl: parsed.data.transparentImageUrl || null,
        anchorX: parsed.data.anchorX,
        anchorY: parsed.data.anchorY,
        scale: parsed.data.scale,
        rotationDeg: parsed.data.rotationDeg,
        isEligible: parsed.data.isEligible,
        updatedById: session.user.id,
      },
      update: {
        jewelleryKind: parsed.data.jewelleryKind,
        transparentImageUrl: parsed.data.transparentImageUrl || null,
        anchorX: parsed.data.anchorX,
        anchorY: parsed.data.anchorY,
        scale: parsed.data.scale,
        rotationDeg: parsed.data.rotationDeg,
        isEligible: parsed.data.isEligible,
        updatedById: session.user.id,
      },
      select: { id: true },
    });

    revalidatePath("/virtual-try-on");
    revalidatePath(`/products/${product.slug}`);
    return { success: true, data: { id: saved.id } };
  } catch (error) {
    console.error("saveTryOnCalibration error:", error);
    return { success: false, error: "Could not save calibration" };
  }
}
