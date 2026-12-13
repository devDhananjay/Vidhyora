import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import prisma from "@/lib/prisma";
import { buildProductWhere } from "@/lib/products/product-query";
import { JEWELLERY_TOOLS, TOOL_MAP } from "@/lib/tools/jewellery-tools";
import { JewelleryToolRunner } from "@/components/tools/jewellery-tool-runner";
import { formatCurrency } from "@/lib/utils";

export function generateStaticParams() {
  return JEWELLERY_TOOLS.map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!Object.hasOwn(TOOL_MAP, slug)) notFound();
  const tool = TOOL_MAP[slug];
  return publicPageMetadata({
    title: `${tool.title} | Vidyora Jewellery Studio`,
    description: tool.description,
    path: `/tools/${tool.slug}`,
  });
}

export default async function JewelleryToolPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!Object.hasOwn(TOOL_MAP, slug)) notFound();
  const tool = TOOL_MAP[slug];

  const relatedProducts = await prisma.product.findMany({
    where: buildProductWhere({ q: tool.searchQuery }),
    include: {
      images: {
        where: { kind: { not: "VIDEO" } },
        orderBy: { sortOrder: "asc" },
        take: 1,
      },
    },
    take: 4,
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
        <Link
          href="/tools"
          className="inline-flex items-center gap-2 text-sm text-[#8b2e2e] hover:underline"
        >
          <ArrowLeft className="size-4" />
          All Jewellery Studio Tools
        </Link>

        <div className="mt-4 rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm md:p-8">
          <h1 className="font-serif text-3xl text-[#2b1a16]">{tool.title}</h1>
          <p className="mt-1.5 text-sm text-neutral-600">{tool.description}</p>

          <div className="mt-6">
            <JewelleryToolRunner slug={tool.slug} />
          </div>
        </div>

        {relatedProducts.length > 0 ? (
          <div className="mt-10">
            <h2 className="font-serif text-2xl text-[#2b1a16]">
              Explore Matching Vidyora Pieces
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {relatedProducts.map((p) => {
                const img = p.images[0]?.url || p.thumbnail;
                return (
                  <Link
                    key={p.id}
                    href={`/products/${p.slug}`}
                    className="rounded-2xl border border-neutral-200 bg-white p-3 transition hover:border-[#8b2e2e]/40"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-[#faf8f6]">
                      {img ? (
                        <Image
                          src={img}
                          alt={p.name}
                          fill
                          className="object-cover"
                        />
                      ) : null}
                    </div>
                    <p className="mt-2.5 line-clamp-1 text-sm font-medium text-[#2b1a16]">
                      {p.name}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[#8b2e2e]">
                      {formatCurrency(Number(p.basePrice))}
                    </p>
                  </Link>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
