"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { addCustomCombo } from "@/actions/combos/build-combo";
import { comboTypes, previewCombo } from "@/lib/cart/combo";
import { merchantVariantUrl } from "@/lib/merchant/variant-url";
import { Button } from "@/components/ui/button";
import { GIFT_PACKAGING_FEE } from "@/lib/cart/gift-packaging";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { formatCurrency } from "@/lib/utils";

export type ComboPiece = {
  id: string;
  name: string;
  slug: string;
  type: (typeof comboTypes)[number];
  variants: Array<{ id: string; sku: string; price: number; label: string }>;
};

type Choice = { productId: string; variantId: string };

export function ComboBuilder({ pieces, maxPieces, distinct, discountPercent }: {
  pieces: ComboPiece[];
  maxPieces: number;
  distinct: boolean;
  discountPercent: number;
}) {
  const fieldId = useId();
  const [items, setItems] = useState<Choice[]>([]);
  const [giftPackaging, setGiftPackaging] = useState(false);
  const [type, setType] = useState<(typeof comboTypes)[number] | "">("");
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  const selected = pieces.find((piece) => piece.id === productId);
  const options = pieces.filter((piece) => (type === "" || piece.type === type) &&
    !items.some((choice) => choice.productId === piece.id ||
      (distinct && pieces.find((saved) => saved.id === choice.productId)?.type === piece.type)));
  const picks = items.flatMap((choice) => {
    const piece = pieces.find((entry) => entry.id === choice.productId);
    const variant = piece?.variants.find((option) => option.id === choice.variantId);
    return piece && variant ? [{ piece, variant }] : [];
  });
  const price = previewCombo(picks.map(({ variant }) => variant.price), discountPercent);
  const selectClass = "mt-1 block min-h-11 w-full min-w-0 truncate rounded-md border bg-white px-2 text-sm";

  if (!pieces.length) return <p>There are no available combo pieces right now. <Link className="underline" href="/products">Browse jewellery</Link></p>;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <fieldset disabled={pending || items.length >= maxPieces} className="min-w-0 space-y-4 rounded-xl border p-4">
        <legend className="px-2 font-medium">Choose a piece</legend>
        <div>
          <label className="block" htmlFor={`${fieldId}-type`}>Jewellery type</label>
          <select id={`${fieldId}-type`} className={selectClass} value={type} onChange={(event) => {
            setType(event.target.value as typeof type); setProductId(""); setVariantId("");
          }}>
            <option value="">All types</option>
            {comboTypes.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
        <div>
          <label className="block" htmlFor={`${fieldId}-product`}>Product</label>
          <select id={`${fieldId}-product`} className={selectClass} value={productId} onChange={(event) => {
            const id = event.target.value;
            setProductId(id);
            setVariantId(pieces.find((piece) => piece.id === id)?.variants[0]?.id ?? "");
          }}>
            <option value="">Choose a product</option>
            {options.map((piece) => <option key={piece.id} value={piece.id}>{piece.name}</option>)}
          </select>
        </div>
        {selected ? (
          <div>
            <label className="block" htmlFor={`${fieldId}-variant`}>Variant</label>
            <select id={`${fieldId}-variant`} className={selectClass} value={variantId} onChange={(event) => setVariantId(event.target.value)}>
              {selected.variants.map((variant) => (
                <option key={variant.id} value={variant.id}>{variant.label} · {formatCurrency(variant.price)}</option>
              ))}
            </select>
          </div>
        ) : null}
        <Button type="button" disabled={!productId || !variantId} onClick={() => {
          setItems([...items, { productId, variantId }]); setNotice(""); setProductId(""); setVariantId("");
        }}>Add to preview</Button>
      </fieldset>
      <div className="space-y-4 rounded-xl border p-4">
        <h2 className="font-serif text-2xl text-brand">Your combo</h2>
        <ul className="space-y-2">
          {picks.map(({ piece, variant }) => (
            <li key={variant.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <Link className="text-brand underline" href={merchantVariantUrl(piece.slug, variant.sku)}>
                {piece.name} · {variant.label}
              </Link>
              <button type="button" className="min-h-11 underline" disabled={pending} onClick={() => {
                setItems(items.filter((item) => item.variantId !== variant.id)); setNotice("");
              }}>Remove</button>
            </li>
          ))}
        </ul>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={giftPackaging} disabled={pending}
            onChange={(event) => setGiftPackaging(event.target.checked)} />
          Gift packaging for each piece ({formatCurrency(GIFT_PACKAGING_FEE)} per line)
        </label>
        {price.discountPaise > 0 ? <p>Combo saving {formatCurrency(price.discountPaise / 100)}</p> : null}
        <p className="font-medium">Jewellery subtotal {formatCurrency(price.totalPaise / 100)}</p>
        <p className="text-sm text-muted-foreground">Packaging and shipping are calculated in your bag and checkout.</p>
        <Button disabled={pending || items.length < 2} onClick={() => {
          setNotice("");
          start(async () => {
            try {
              const response = await addCustomCombo({
                items, giftPackaging, quotedDiscountPercent: discountPercent, quotedSubtotalPaise: price.subtotalPaise,
              });
              if (!response.success) { setNotice(response.error); return; }
              setNotice(`Added ${response.data.addedCount} pieces to your bag.`);
              setItems([]);
              openCartDrawer();
            } catch {
              setNotice("Could not add your combo. Please try again.");
            }
          });
        }}>{pending ? "Adding…" : "Add combo to bag"}</Button>
        <p role="status" className="text-sm">{notice}</p>
      </div>
    </div>
  );
}
