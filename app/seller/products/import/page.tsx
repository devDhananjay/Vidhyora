import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSeller } from "@/lib/auth-helpers";
import { BulkImportCard } from "@/components/seller/bulk-import-card";

export const metadata: Metadata = {
  title: "Bulk Import Products | Vidyora Seller",
};

export default async function SellerBulkImportPage() {
  await requireSeller();

  return (
    <div className="space-y-6 p-6">
      <Link
        href="/seller/products"
        className="inline-flex items-center gap-2 text-sm text-[#8b2e2e] hover:underline"
      >
        <ArrowLeft className="size-4" />
        Back to Seller Products
      </Link>
      <h1 className="font-serif text-2xl text-brand">Bulk Product Import</h1>
      <BulkImportCard />
    </div>
  );
}
