"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GitCompareArrows, X } from "lucide-react";
import { useCompare } from "@/components/products/compare-context";

export function CompareTray() {
  const pathname = usePathname();
  const { items, removeCompare, clearCompare } = useCompare();

  if (items.length === 0 || pathname === "/compare" || pathname === "/checkout") {
    return null;
  }

  const idsParam = encodeURIComponent(items.map((i) => i.id).join(","));

  return (
    <div
      className="fixed bottom-20 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#ead9c4] bg-white/95 p-3 shadow-[0_14px_36px_rgba(43,26,22,0.18)] backdrop-blur-md print:hidden sm:bottom-6 sm:left-6"
      role="region"
      aria-label="Compare jewellery"
    >
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="relative size-11 overflow-hidden rounded-lg border border-neutral-200 bg-[#eef3f2]"
            >
              {item.image ? (
                <Image
                  src={item.image}
                  alt={item.name}
                  fill
                  className="object-cover"
                  sizes="44px"
                />
              ) : (
                <span className="flex size-full items-center justify-center font-serif text-xs text-neutral-400">
                  V
                </span>
              )}
              <button
                type="button"
                onClick={() => removeCompare(item.id)}
                aria-label={`Remove ${item.name} from compare`}
                className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-black/65 text-white"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <Link
            href={`/compare?ids=${idsParam}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#8b2e2e] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#7a2727]"
          >
            <GitCompareArrows className="size-3.5" />
            Compare ({items.length})
          </Link>
          <button
            type="button"
            onClick={clearCompare}
            className="text-[11px] text-neutral-500 hover:text-[#8b2e2e]"
          >
            Clear all
          </button>
        </div>
      </div>
    </div>
  );
}
