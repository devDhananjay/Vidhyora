"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

export type JewelleryBoxEntry = {
  id: string;
  source: "PURCHASED" | "MANUAL";
  title: string;
  category: string;
  material: string;
  purchaseDate: string | null;
  purchasePrice: number | null;
  imageUrl: string | null;
  orderId: string | null;
  orderNumber: string | null;
  productId: string | null;
  productSlug: string | null;
  warrantyNotes: string;
  careNotes: string;
};

const addManualSchema = z.object({
  title: z.string().trim().min(2, "Enter a piece name").max(100),
  category: z.string().trim().max(40).optional(),
  material: z.string().trim().max(60).optional(),
  purchaseDate: z.string().optional(),
  purchasePrice: z.number().min(0).max(10000000).optional(),
  warrantyNotes: z.string().trim().max(300).optional(),
  careNotes: z.string().trim().max(400).optional(),
  notes: z.string().trim().max(400).optional(),
});

function defaultCareForMaterial(material: string): string {
  const m = material.toLowerCase();
  if (m.includes("steel") || m.includes("anti-tarnish") || m.includes("316l")) {
    return "Wipe gently with a soft dry cloth after wear; store individually to avoid scratches.";
  }
  if (m.includes("silver")) {
    return "Keep inside an airtight zip pouch with an anti-tarnish strip away from moisture.";
  }
  if (m.includes("kundan") || m.includes("pearl")) {
    return "Store flat in cushioned velvet; avoid perfumes, hairspray, and water contact.";
  }
  return "Store dry away from perfumes and harsh chemicals; clean gently with a soft microfibre cloth.";
}

export async function getMyJewelleryBox(): Promise<JewelleryBoxEntry[]> {
  const session = await auth();
  if (!session?.user?.id) return [];

  const [purchasedOrders, manualRows] = await Promise.all([
    prisma.order.findMany({
      where: {
        userId: session.user.id,
        orderStatus: { notIn: ["CANCELLED", "REFUNDED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                slug: true,
                thumbnail: true,
                attributes: true,
                category: { select: { name: true } },
                policy: {
                  select: { warrantyAvailable: true, warrantyMonths: true },
                },
                images: {
                  where: { kind: { not: "VIDEO" } },
                  orderBy: { sortOrder: "asc" },
                  take: 1,
                },
              },
            },
          },
        },
      },
    }),
    safeSchemaQuery(
      () =>
        prisma.digitalJewelleryItem.findMany({
          where: { userId: session.user.id },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
      [],
    ),
  ]);

  const entries: JewelleryBoxEntry[] = [];

  for (const order of purchasedOrders) {
    for (const item of order.items) {
      const attrs =
        item.product.attributes && typeof item.product.attributes === "object"
          ? (item.product.attributes as Record<string, unknown>)
          : {};
      const material =
        (typeof attrs.metal === "string" && attrs.metal) ||
        (typeof attrs.material === "string" && attrs.material) ||
        "Stainless Steel";

      const warrantyNotes = item.product.policy?.warrantyAvailable
        ? `${item.product.policy.warrantyMonths}-month seller warranty`
        : "Standard Vidyora quality assurance";

      entries.push({
        id: `order-${item.id}`,
        source: "PURCHASED",
        title: item.productName,
        category: item.product.category.name,
        material,
        purchaseDate: order.createdAt.toISOString(),
        purchasePrice: Number(item.total),
        imageUrl:
          item.product.images[0]?.url || item.product.thumbnail || null,
        orderId: order.id,
        orderNumber: order.orderNumber,
        productId: item.product.id,
        productSlug: item.product.slug,
        warrantyNotes,
        careNotes: defaultCareForMaterial(material),
      });
    }
  }

  for (const row of manualRows) {
    const material = row.material || "Fine / Personal Piece";
    entries.push({
      id: row.id,
      source: "MANUAL",
      title: row.title,
      category: row.category || "Personal Collection",
      material,
      purchaseDate: row.purchaseDate ? row.purchaseDate.toISOString() : null,
      purchasePrice: row.purchasePrice ? Number(row.purchasePrice) : null,
      imageUrl: row.imageUrl,
      orderId: row.orderId,
      orderNumber: null,
      productId: row.productId,
      productSlug: null,
      warrantyNotes: row.warrantyNotes || "Personal heirloom / external piece",
      careNotes: row.careNotes || defaultCareForMaterial(material),
    });
  }

  return entries;
}

export async function addManualJewelleryItem(
  rawInput: z.infer<typeof addManualSchema>,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in" };
  }

  const parsed = addManualSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid jewellery entry",
    };
  }

  try {
    const created = await prisma.digitalJewelleryItem.create({
      data: {
        userId: session.user.id,
        title: parsed.data.title,
        category: parsed.data.category || "Personal Jewellery",
        material: parsed.data.material || "Gold / Alloy",
        purchaseDate: parsed.data.purchaseDate
          ? new Date(parsed.data.purchaseDate)
          : null,
        purchasePrice: parsed.data.purchasePrice ?? null,
        warrantyNotes: parsed.data.warrantyNotes || null,
        careNotes: parsed.data.careNotes || null,
        notes: parsed.data.notes || null,
      },
      select: { id: true },
    });

    revalidatePath("/account/jewellery-box");
    return { success: true, data: { id: created.id } };
  } catch (error) {
    console.error("addManualJewelleryItem error:", error);
    return { success: false, error: "Could not save to Jewellery Box" };
  }
}

export async function deleteManualJewelleryItem(
  itemId: string,
): Promise<ActionResult<{ deleted: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    await prisma.digitalJewelleryItem.deleteMany({
      where: { id: itemId, userId: session.user.id },
    });
    revalidatePath("/account/jewellery-box");
    return { success: true, data: { deleted: true } };
  } catch (error) {
    console.error("deleteManualJewelleryItem error:", error);
    return { success: false, error: "Could not remove item" };
  }
}
