"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { FileText, Gem, Plus, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import {
  addManualJewelleryItem,
  deleteManualJewelleryItem,
  type JewelleryBoxEntry,
} from "@/actions/account/jewellery-box";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";
import { formatCurrency } from "@/lib/utils";

export function JewelleryBoxClient({
  initialItems,
}: {
  initialItems: JewelleryBoxEntry[];
}) {
  const [items, setItems] = useState<JewelleryBoxEntry[]>(initialItems);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Earrings");
  const [material, setMaterial] = useState("22K Gold");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [warrantyNotes, setWarrantyNotes] = useState("");
  const [pending, startTransition] = useTransition();

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await addManualJewelleryItem({
        title,
        category,
        material,
        purchaseDate: purchaseDate || undefined,
        purchasePrice: purchasePrice ? Number(purchasePrice) : undefined,
        warrantyNotes: warrantyNotes || undefined,
      });

      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }

      setItems((prev) => [
        {
          id: res.data.id,
          source: "MANUAL",
          title,
          category,
          material,
          purchaseDate: purchaseDate ? new Date(purchaseDate).toISOString() : null,
          purchasePrice: purchasePrice ? Number(purchasePrice) : null,
          imageUrl: null,
          orderId: null,
          orderNumber: null,
          productId: null,
          productSlug: null,
          warrantyNotes: warrantyNotes || "Personal heirloom / external piece",
          careNotes:
            "Store dry away from perfumes and harsh chemicals; clean gently with a soft microfibre cloth.",
        },
        ...prev,
      ]);
      setTitle("");
      setPurchaseDate("");
      setPurchasePrice("");
      setWarrantyNotes("");
      setShowAdd(false);
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const res = await deleteManualJewelleryItem(id);
      if (res.success) {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5d9cc] bg-white p-5">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#8b2e2e] uppercase">
            Digital Vault
          </p>
          <p className="mt-1 text-sm text-neutral-600">
            Vidyora orders are added automatically with invoices, care guides and styling links.
            Add personal pieces below to organize your complete wardrobe.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="rounded-full bg-[#8b2e2e] text-white hover:bg-[#702222]"
        >
          <Plus className="mr-1.5 size-4" />
          Add Personal Piece
        </Button>
      </div>

      {showAdd ? (
        <form
          onSubmit={handleAdd}
          className="grid gap-4 rounded-2xl border border-[#e5d9cc] bg-white p-5 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Piece Title *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Grandmother's Kundan Polki Necklace"
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Category
            </label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Material / Purity
            </label>
            <input
              type="text"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Purchase Date
            </label>
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Value (₹)
            </label>
            <input
              type="number"
              min={0}
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Warranty / Notes
            </label>
            <input
              type="text"
              value={warrantyNotes}
              onChange={(e) => setWarrantyNotes(e.target.value)}
              placeholder="Hallmark / storage note"
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button
              type="submit"
              disabled={pending}
              className="bg-[#8b2e2e] text-white hover:bg-[#702222]"
            >
              Save to Jewellery Box
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAdd(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#e5d9cc] bg-white p-12 text-center">
          <Gem className="mx-auto size-9 text-[#8b2e2e]/50" />
          <p className="mt-3 font-medium text-[#2b1a16]">
            Your Digital Jewellery Box is empty
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Items you purchase on Vidyora appear here automatically, or click &ldquo;Add Personal Piece&rdquo; above.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-5"
            >
              <div>
                <div className="flex items-start gap-4">
                  <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#faf8f6]">
                    {item.imageUrl ? (
                      <Image
                        src={item.imageUrl}
                        alt={item.title}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <Gem className="size-7 text-[#8b2e2e]/50" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#f6ebe8] px-2.5 py-0.5 text-[10px] font-semibold text-[#8b2e2e] uppercase">
                        {item.source === "PURCHASED" ? "Vidyora Order" : "Personal"} · {item.category}
                      </span>
                      {item.source === "MANUAL" ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="text-neutral-400 hover:text-red-600"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
                    </div>
                    <h2 className="mt-1.5 font-serif text-lg font-medium text-[#2b1a16]">
                      {item.title}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Material: {item.material}
                      {item.purchasePrice !== null
                        ? ` · ${formatCurrency(item.purchasePrice)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2 rounded-xl bg-[#faf8f6] p-3.5 text-xs text-neutral-700">
                  <p className="flex items-start gap-1.5">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#8b2e2e]" />
                    <span>
                      <strong>Warranty:</strong> {item.warrantyNotes}
                    </span>
                  </p>
                  <p className="flex items-start gap-1.5">
                    <Sparkles className="mt-0.5 size-3.5 shrink-0 text-[#8b2e2e]" />
                    <span>
                      <strong>Care:</strong> {item.careNotes}
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-neutral-100 pt-3 text-xs">
                {item.orderId ? (
                  <Link
                    href={`/orders/${item.orderId}/invoice`}
                    className="inline-flex items-center gap-1 font-medium text-[#2b1a16] hover:text-[#8b2e2e]"
                  >
                    <FileText className="size-3.5" />
                    Invoice ({item.orderNumber})
                  </Link>
                ) : null}
                {item.productSlug ? (
                  <Link
                    href={`/products/${item.productSlug}`}
                    className="font-semibold text-[#8b2e2e] hover:underline"
                  >
                    Reorder / View Piece →
                  </Link>
                ) : null}
                <Link
                  href="/ai-stylist"
                  className="ml-auto font-medium text-neutral-600 hover:text-[#8b2e2e]"
                >
                  Style matching set
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
