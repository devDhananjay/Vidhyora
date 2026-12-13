import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { getMyStylistLooks } from "@/actions/stylist/stylist-actions";
import { AiStylistStudio } from "@/components/stylist/ai-stylist-studio";

export const metadata: Metadata = publicPageMetadata({
  title: "Vidyora AI Stylist — Personal Jewellery Assistant",
  description: "Match earrings, necklaces, bangles and rings to your saree, lehenga or western outfit with Vidyora AI Stylist.",
  path: "/ai-stylist",
});

export default async function AiStylistPage({
  searchParams,
}: {
  searchParams: Promise<{ look?: string }>;
}) {
  const { look } = await searchParams;
  const [session, history] = await Promise.all([auth(), getMyStylistLooks()]);

  let sharedLook: Parameters<typeof AiStylistStudio>[0]["sharedLook"] = null;
  if (look?.trim()) {
    const saved = await safeSchemaQuery(
      () =>
        prisma.stylistLook.findUnique({
          where: { shareCode: look.trim() },
        }),
      null,
    );
    if (saved && Array.isArray(saved.productIds)) {
      const ids = saved.productIds.filter(
        (id): id is string => typeof id === "string",
      );
      const products = ids.length
        ? await prisma.product.findMany({
            where: {
              id: { in: ids },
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
          })
        : [];

      const pieces = products
        .map((p) => {
          const v = p.variants.find((vr) => vr.stock - vr.reservedStock > 0);
          if (!v) return null;
          return {
            productId: p.id,
            variantId: v.id,
            slug: p.slug,
            name: p.name,
            brand: p.brand,
            categoryName: p.category.name,
            price: Number(v.price),
            compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
            availableStock: v.stock - v.reservedStock,
            image: p.images[0]?.url || p.thumbnail || null,
            metalLabel: "Vidyora Curated",
            reason: "Part of this saved styling look.",
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      sharedLook = {
        title: saved.title,
        aiSummary: saved.aiSummary,
        outfitColor: saved.outfitColor,
        outfitCategory: saved.outfitCategory,
        preferredMetal: saved.preferredMetal,
        pieces,
      };
    }
  }

  return (
    <div className="bg-[#faf8f6]">
      <AiStylistStudio
        initialHistory={history}
        sharedLook={sharedLook}
        isSignedIn={Boolean(session?.user?.id)}
      />
    </div>
  );
}
