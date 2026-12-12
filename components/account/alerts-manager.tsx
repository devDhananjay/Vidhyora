"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { BellOff, BellRing } from "lucide-react";
import { unsubscribeProductAlert } from "@/actions/products/product-alerts";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";
import { formatCurrency } from "@/lib/utils";

export type AlertItemRow = {
  id: string;
  type: "PRICE_DROP" | "BACK_IN_STOCK";
  targetPrice: number | null;
  createdAt: string;
  product: {
    id: string;
    slug: string;
    name: string;
    basePrice: number;
    image: string | null;
  };
};

export function AlertsManager({ initial }: { initial: AlertItemRow[] }) {
  const [alerts, setAlerts] = useState(initial);
  const [pending, startTransition] = useTransition();

  function handleUnsubscribe(alert: AlertItemRow) {
    startTransition(async () => {
      const res = await unsubscribeProductAlert({
        productId: alert.product.id,
        type: alert.type,
      });
      if (res.success) {
        setAlerts((prev) => prev.filter((a) => a.id !== alert.id));
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  if (alerts.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#e5d9cc] bg-white p-12 text-center">
        <BellRing className="mx-auto size-8 text-[#8b2e2e]/50" />
        <p className="mt-3 font-medium text-[#2b1a16]">No active product alerts</p>
        <p className="mt-1 text-sm text-neutral-500">
          Tap &ldquo;Notify me&rdquo; or set a price-drop alert on any product page to monitor it here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {alerts.map((a) => (
        <div
          key={a.id}
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-4"
        >
          <Link href={`/products/${a.product.slug}`} className="flex items-center gap-3">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-[#faf8f6]">
              {a.product.image ? (
                <Image
                  src={a.product.image}
                  alt={a.product.name}
                  fill
                  className="object-cover"
                />
              ) : null}
            </div>
            <div>
              <span className="rounded-full bg-[#f6ebe8] px-2 py-0.5 text-[10px] font-semibold text-[#8b2e2e] uppercase">
                {a.type === "PRICE_DROP" ? "Price Drop Alert" : "Back in Stock"}
              </span>
              <p className="mt-1 font-medium text-[#2b1a16]">{a.product.name}</p>
              <p className="text-xs text-neutral-500">
                Current Price: {formatCurrency(a.product.basePrice)}
                {a.targetPrice !== null
                  ? ` · Watched from ${formatCurrency(a.targetPrice)}`
                  : ""}
              </p>
            </div>
          </Link>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => handleUnsubscribe(a)}
            className="gap-1.5"
          >
            <BellOff className="size-3.5" />
            Remove Alert
          </Button>
        </div>
      ))}
    </div>
  );
}
