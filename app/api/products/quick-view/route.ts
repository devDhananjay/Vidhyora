import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { imageUrlsForProduct, jewelleryCardMeta, sellableStock } from "@/lib/products/product-card-data";

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim() || "";
  if (!slug) {
    return NextResponse.json({ error: "Missing product slug" }, { status: 400 });
  }

  try {
    const product = await prisma.product.findFirst({
      where: {
        slug,
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        seller: { verificationStatus: "APPROVED" },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        brand: true,
        shortDescription: true,
        basePrice: true,
        compareAtPrice: true,
        thumbnail: true,
        attributes: true,
        certificateNumber: true,
        category: { select: { name: true, slug: true } },
        images: {
          where: { kind: "IMAGE" },
          select: { url: true },
          orderBy: { sortOrder: "asc" },
          take: 6,
        },
        variants: {
          where: { isActive: true },
          select: {
            id: true,
            sku: true,
            price: true,
            compareAtPrice: true,
            stock: true,
            reservedStock: true,
            weight: true,
            attributes: true,
          },
          orderBy: { price: "asc" },
        },
        policy: {
          select: {
            returnAllowed: true,
            returnWindowDays: true,
            warrantyAvailable: true,
            warrantyMonths: true,
          },
        },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const meta = jewelleryCardMeta(product.attributes);
    return NextResponse.json({
      id: product.id,
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      categoryName: product.category.name,
      shortDescription: product.shortDescription,
      basePrice: Number(product.basePrice),
      compareAtPrice: product.compareAtPrice
        ? Number(product.compareAtPrice)
        : null,
      images: imageUrlsForProduct(product),
      materialLabel: meta.label,
      isCertified: Boolean(product.certificateNumber),
      policy: product.policy,
      variants: product.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        price: Number(v.price),
        compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
        availableStock: sellableStock(v),
        weight: v.weight ? Number(v.weight) : null,
        label:
          v.attributes && typeof v.attributes === "object" && !Array.isArray(v.attributes)
            ? Object.values(v.attributes as Record<string, unknown>)
                .filter((val) => val != null && val !== "")
                .map(String)
                .join(" · ") || v.sku
            : v.sku,
      })),
    });
  } catch (error) {
    console.error("Quick view API error:", error);
    return NextResponse.json({ error: "Failed to load product" }, { status: 500 });
  }
}
