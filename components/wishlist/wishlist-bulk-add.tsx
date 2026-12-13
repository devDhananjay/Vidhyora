"use client";

import { useState, useTransition } from "react";
import { addWishlistToCart } from "@/actions/wishlist/manage-wishlist";
import { Button } from "@/components/ui/button";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";

export function WishlistBulkAdd() {
  const [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-1">
      <Button type="button" variant="outline" disabled={pending} onClick={() => {
        setNotice("");
        start(async () => {
          const result = await addWishlistToCart();
          if (!result.success) { setNotice(result.error); return; }
          const { addedCount, skippedCount } = result.data;
          setNotice(`Added ${addedCount} pieces.${skippedCount ? ` Skipped ${skippedCount} unavailable or duplicate saved items.` : ""}`);
          openCartDrawer();
        });
      }}>{pending ? "Adding…" : "Add available items to bag"}</Button>
      <p role="status" className="text-sm">{notice}</p>
    </div>
  );
}
