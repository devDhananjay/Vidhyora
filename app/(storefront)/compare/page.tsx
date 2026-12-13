import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { comparisonAttribute, comparisonIds } from "@/lib/products/compare-specifications";
import { formatCurrency } from "@/lib/utils";
import {
  imageUrlsForProduct,
  jewelleryCardMeta,
  sellableStock,
} from "@/lib/products/product-card-data";

export const metadata: Metadata = {
  title: "Compare Jewellery",
  description:
    "Compare VIDYORA jewellery side by side — pricing, material, finish, weight, return policy, and stock availability.",
  robots: { index: false, follow: true },
};

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string | string[] }>;
}) {
  const { ids: rawIds } = await searchParams;
  const ids = comparisonIds(rawIds);

  const catalogue = ids.length
    ? await prisma.product.findMany({
        where: {
          id: { in: ids },
          status: "ACTIVE",
          approvalStatus: "APPROVED",
          seller: { verificationStatus: "APPROVED" },
        },
        include: {
          category: { select: { name: true } },
          seller: { select: { businessName: true } },
          images: {
            where: { kind: "IMAGE" },
            orderBy: { sortOrder: "asc" },
            take: 1,
          },
          variants: {
            where: { isActive: true },
            orderBy: { price: "asc" },
          },
          policy: true,
        },
      })
    : [];

  const products = ids.flatMap((id) => catalogue.filter((product) => product.id === id));
  const reviews = products.length ? await prisma.review.groupBy({
    by: ["productId"],
    where: { productId: { in: products.map((product) => product.id) }, status: "APPROVED", rating: { gte: 1, lte: 5 } },
    _avg: { rating: true }, _count: { _all: true },
  }) : [];
  const ratings = new Map(reviews.map((review) => [review.productId, review]));
  const specRows = [
    ["Plating", ["plating", "platingtype", "coating"]],
    ["Finish", ["finish", "surfacefinish"]],
    ["Stone", ["stone", "stonetype"]],
    ["Style", ["style", "design"]],
    ["Care", ["care", "careinstructions", "careguide"]],
  ] as const;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl text-brand sm:text-4xl">
            Compare Jewellery
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Side-by-side comparison of real specifications, pricing, and return eligibility.
          </p>
        </div>
        <Link
          href="/products"
          className="rounded-full border border-[#8b2e2e]/30 px-5 py-2 text-xs font-medium text-[#8b2e2e] hover:bg-[#faf8f6]"
        >
          Browse all jewellery
        </Link>
      </div>

      {products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#ead9c4] bg-[#faf8f6] p-12 text-center">
          <h2 className="font-serif text-2xl text-brand">
            No products selected to compare
          </h2>
          <p className="mt-2 text-sm text-neutral-600">
            Click the Compare button on any jewellery card to compare up to 4 pieces side by side.
          </p>
          <Link
            href="/products"
            className="mt-5 inline-flex rounded-full bg-[#8b2e2e] px-6 py-2.5 text-xs font-medium text-white"
          >
            Explore catalogue
          </Link>
        </div>
      ) : (
        <div role="region" aria-label="Product comparison table" tabIndex={0} className="overflow-x-auto rounded-2xl border border-[#ead9c4] bg-white">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#ead9c4] bg-[#faf8f6]">
                <th scope="col" className="w-40 p-4 font-medium text-neutral-600">Piece</th>
                {products.map((product) => {
                  const img = imageUrlsForProduct(product)[0] ?? null;
                  return (
                    <th scope="col" key={product.id} className="min-w-[200px] p-4 align-top">
                      <Link href={`/products/${product.slug}`} className="group block">
                        <div className="relative aspect-square w-36 overflow-hidden rounded-xl bg-[#eef3f2]">
                          {img ? (
                            <Image
                              src={img}
                              alt={product.name}
                              fill
                              className="object-cover transition group-hover:scale-105"
                              sizes="144px"
                            />
                          ) : null}
                        </div>
                        <p className="mt-3 font-serif text-base font-normal text-neutral-900 group-hover:text-[#8b2e2e]">
                          {product.name}
                        </p>
                      </Link>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              <tr>
                <td className="p-4 font-medium text-neutral-600">Price</td>
                {products.map((p) => (
                  <td key={p.id} className="p-4 font-semibold text-[#8b2e2e]">
                    {formatCurrency(Number(p.basePrice))}
                    {p.compareAtPrice && Number(p.compareAtPrice) > Number(p.basePrice) ? (
                      <span className="ml-2 text-xs font-normal text-neutral-400 line-through">
                        {formatCurrency(Number(p.compareAtPrice))}
                      </span>
                    ) : null}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-neutral-600">Category</td>
                {products.map((p) => (
                  <td key={p.id} className="p-4 text-neutral-700">
                    {p.category.name}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-neutral-600">Material</td>
                {products.map((p) => {
                  const meta = jewelleryCardMeta(p.attributes);
                  return (
                    <td key={p.id} className="p-4 text-neutral-700">
                      {meta.metal || "—"}
                    </td>
                  );
                })}
              </tr>
              {specRows.map(([label, keys]) => (
                <tr key={label}>
                  <th scope="row" className="p-4 font-medium text-neutral-600">{label}</th>
                  {products.map((product) => (
                    <td key={product.id} className="p-4 text-neutral-700">
                      {comparisonAttribute(product.attributes, ...keys) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <th scope="row" className="p-4 font-medium text-neutral-600">Size options</th>
                {products.map((product) => {
                  const sizes = [...new Set(product.variants.map((variant) =>
                    comparisonAttribute(variant.attributes, "size", "ringsize", "banglesize", "necklacelength")
                    ?? (variant.length != null ? `${Number(variant.length)} cm` : undefined)).filter(Boolean))];
                  return <td key={product.id} className="p-4 text-neutral-700">{sizes.join(", ") ||
                    comparisonAttribute(product.attributes, "size", "ringsize", "banglesize") || "—"}</td>;
                })}
              </tr>
              <tr>
                <th scope="row" className="p-4 font-medium text-neutral-600">Customer rating</th>
                {products.map((product) => {
                  const rating = ratings.get(product.id);
                  return <td key={product.id} className="p-4 text-neutral-700">{rating?._avg.rating != null
                    ? `${rating._avg.rating.toFixed(1)}/5 (${rating._count._all})` : "No reviews yet"}</td>;
                })}
              </tr>
              <tr>
                <td className="p-4 font-medium text-neutral-600">Weight</td>
                {products.map((p) => {
                  const w = p.variants[0]?.weight;
                  return (
                    <td key={p.id} className="p-4 text-neutral-700">
                      {w ? `${Number(w)} g` : "—"}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="p-4 font-medium text-neutral-600">Availability</td>
                {products.map((p) => {
                  const totalStock = p.variants.reduce(
                    (sum, v) => sum + sellableStock(v),
                    0,
                  );
                  return (
                    <td key={p.id} className="p-4">
                      {totalStock > 0 ? (
                        <span className="rounded-full bg-[#e8f5ef] px-2.5 py-1 text-xs font-medium text-[#2f6b4f]">
                          In stock ({totalStock})
                        </span>
                      ) : (
                        <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700">
                          Out of stock
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="p-4 font-medium text-neutral-600">Returns &amp; Warranty</td>
                {products.map((p) => (
                  <td key={p.id} className="p-4 text-xs text-neutral-600">
                    {p.policy?.returnAllowed
                      ? `${p.policy.returnWindowDays}-day returns`
                      : p.policy ? "Non-returnable" : "See product return policy"}
                    {p.policy?.warrantyAvailable
                      ? ` · ${p.policy.warrantyMonths}-month warranty`
                      : ""}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-neutral-600">Seller</td>
                {products.map((p) => (
                  <td key={p.id} className="p-4 text-neutral-700">
                    {p.seller.businessName}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4" />
                {products.map((p) => (
                  <td key={p.id} className="p-4">
                    <Link
                      href={`/products/${p.slug}`}
                      className="inline-flex rounded-full bg-[#8b2e2e] px-5 py-2 text-xs font-medium text-white hover:bg-[#7a2727]"
                    >
                      View piece
                    </Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
