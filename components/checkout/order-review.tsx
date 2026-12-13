import { cartUnitPrices } from "@/lib/cart/line-pricing";
import Image from "next/image";
import Link from "next/link";
import { formatCurrency } from "@/lib/utils";
import { formatVariantAttributes } from "@/lib/products/product-card-data";
import { Package } from "lucide-react";
import type { CartItemWithDetails } from "@/types/cart";

type OrderReviewProps = {
  items: CartItemWithDetails[];
};

export function OrderReview({ items }: OrderReviewProps) {
  const unitPrices = cartUnitPrices(items);
  return (
    <div className="rounded-xl border p-4 sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <Package className="size-5 shrink-0 text-primary" />
        <h2 className="font-serif text-xl text-brand md:text-2xl">Review Items</h2>
      </div>

      <div className="space-y-4">
        {items.map((item) => {
          const price = unitPrices.get(item.id)! / 100;
          const attributes = item.variant.attributes as Record<
            string,
            string
          > | null;

          return (
            <div
              key={item.id}
              className="flex flex-col gap-3 border-b pb-4 last:border-0 sm:flex-row sm:gap-4"
            >
              <Link
                href={`/products/${item.product.slug}`}
                className="relative size-20 shrink-0 overflow-hidden rounded"
              >
                {item.product.thumbnail ? (
                  <Image
                    src={item.product.thumbnail}
                    alt={item.product.name}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-muted text-3xl">
                    📦
                  </div>
                )}
              </Link>

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link
                  href={`/products/${item.product.slug}`}
                  className="font-medium hover:text-primary"
                >
                  {item.product.name}
                </Link>

                {attributes && formatVariantAttributes(attributes, 2) ? (
                  <div className="text-sm text-muted-foreground">
                    {formatVariantAttributes(attributes, 2)}
                  </div>
                ) : null}

                <div className="flex items-center gap-3 text-sm">
                  <span className="font-medium">
                    {formatCurrency(price)}
                  </span>
                  <span className="text-muted-foreground">
                    Qty: {item.quantity}
                  </span>
                </div>
                {item.customization ? (
                  <p className="text-xs text-muted-foreground">{item.customization.specSummary} · Crafting fee included</p>
                ) : null}
                {item.giftPackaging ? (
                  <p className="text-xs font-medium text-[#2f6b4f]">
                    Gift packaging included
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between font-semibold sm:block sm:text-right">
                <span className="text-sm font-normal text-muted-foreground sm:hidden">
                  Line total
                </span>
                {formatCurrency(price * item.quantity)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
