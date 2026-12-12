import type { Metadata } from "next";
import prisma from "@/lib/prisma";
import { requireSeller } from "@/lib/auth-helpers";
import { getActingSeller } from "@/lib/seller-context";
import { SellerStudioClient } from "@/components/seller/seller-studio-client";

export const metadata: Metadata = {
  title: "Seller Merchandising Studio | Vidyora Seller",
};

export default async function SellerStudioPage() {
  await requireSeller();
  const acting = await getActingSeller();

  const products = acting
    ? await prisma.product.findMany({
        where: { sellerId: acting.sellerUserId, status: { not: "ARCHIVED" } },
        select: { id: true, name: true, slug: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      })
    : [];

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-serif text-2xl text-brand">
          Seller Merchandising Studio
        </h1>
        <p className="text-sm text-muted-foreground">
          Submit Shoppable Reels, calibrate Vidyora Mirror Try-On assets, enable Personalized
          Jewellery Builder rules, and create Shop-the-Look bundles.
        </p>
      </div>
      <SellerStudioClient products={products} />
    </div>
  );
}
