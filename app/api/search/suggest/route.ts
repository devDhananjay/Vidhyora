import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { productSearch } from "@/lib/search/product-search";
import { formatCurrency } from "@/lib/utils";
import { imageUrlsForProduct } from "@/lib/products/product-card-data";
import { COLLECTION_MAP } from "@/lib/catalog/collections";
import { parseNaturalLanguageQuery } from "@/lib/search/nl-parser";

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q.length < 2) {
      return NextResponse.json({
        items: [],
        categories: [],
        collections: [],
      });
    }

    const limitRaw = Number(request.nextUrl.searchParams.get("limit") || "8");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 12)
      : 8;

    const intent = parseNaturalLanguageQuery(q);
    const lowerQ = q.toLowerCase();

    const [results, matchingCategories] = await Promise.all([
      productSearch.suggest(q, limit),
      prisma.category.findMany({
        where: {
          isActive: true,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            ...(intent.item
              ? [{ slug: { contains: intent.item, mode: "insensitive" as const } }]
              : []),
          ],
        },
        select: { name: true, slug: true },
        take: 4,
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    const matchingCollections = Object.entries(COLLECTION_MAP)
      .filter(([, def]) => {
        const hay = `${def.title} ${def.keywords.join(" ")}`.toLowerCase();
        return (
          hay.includes(lowerQ) ||
          intent.tokens.some((tok) => hay.includes(tok)) ||
          (intent.occasion && def.filters.occasion === intent.occasion) ||
          (intent.maxPrice != null &&
            def.filters.maxPrice != null &&
            Number(def.filters.maxPrice) <= intent.maxPrice + 100)
        );
      })
      .slice(0, 3)
      .map(([slug, def]) => ({
        slug,
        title: def.title,
      }));

    const items = results.map((product) => {
      const images = imageUrlsForProduct({
        thumbnail: product.thumbnail,
        images: product.images,
      });
      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        brand: product.brand,
        priceLabel: formatCurrency(product.basePrice),
        image: images[0] ?? null,
      };
    });

    return NextResponse.json({
      items,
      categories: matchingCategories,
      collections: matchingCollections,
      intent: {
        maxPrice: intent.maxPrice ?? null,
        item: intent.item ?? null,
        occasion: intent.occasion ?? null,
      },
    });
  } catch (error) {
    console.error("Search suggest API error:", error);
    return NextResponse.json(
      { items: [], categories: [], collections: [] },
      { status: 500 },
    );
  }
}
