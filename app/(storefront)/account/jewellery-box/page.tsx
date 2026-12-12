import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAuthOrRedirect } from "@/lib/auth-helpers";
import { getMyJewelleryBox } from "@/actions/account/jewellery-box";
import { JewelleryBoxClient } from "@/components/account/jewellery-box-client";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Digital Jewellery Box",
  description:
    "View your Vidyora jewellery collection, GST invoices, warranty coverage and care instructions.",
};

export default async function JewelleryBoxPage() {
  await requireAuthOrRedirect("/account/jewellery-box");
  const items = await getMyJewelleryBox();

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-5xl px-4 py-10 md:px-6 md:py-14">
        <Link
          href={ROUTES.account}
          className="inline-flex items-center gap-2 text-sm text-[#8b2e2e] hover:underline"
        >
          <ArrowLeft className="size-4" />
          Back to Account
        </Link>

        <h1 className="mt-4 font-serif text-3xl text-brand sm:text-4xl">
          Digital Jewellery Box
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Your purchased Vidyora pieces and personal jewellery inventory in one place.
        </p>

        <div className="mt-8">
          <JewelleryBoxClient initialItems={items} />
        </div>
      </div>
    </div>
  );
}
