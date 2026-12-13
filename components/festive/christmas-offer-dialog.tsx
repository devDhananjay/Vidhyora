"use client";

import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, Check, Copy, Gift, X } from "lucide-react";
import Link from "next/link";
import { getChristmasOffer } from "@/actions/get-christmas-offer";
import { DialogOverlay } from "@/components/ui/dialog";
import { ChristmasFireworks } from "@/components/festive/christmas-fireworks";

const money = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const endDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "long", timeZone: "Asia/Kolkata",
});

export function ChristmasOfferDialog({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<Awaited<ReturnType<typeof getChristmasOffer>>>();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "manual">("idle");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getChristmasOffer().catch(() => null).then((result) => {
      if (!cancelled) setOffer(result);
    });
    return () => { cancelled = true; };
  }, [open]);

  function onOpenChange(next: boolean) {
    if (next) {
      setOffer(undefined);
      setCopyStatus("idle");
    }
    setOpen(next);
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("manual");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <DialogOverlay className="z-[10060] bg-black/60 motion-reduce:animate-none" />
        <Dialog.Content data-vy-festive="christmas-offer-dialog" className="fixed top-1/2 left-1/2 z-[10061] max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-[26rem] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[1.6rem] border border-[#d8b77a]/65 bg-[#fff9ef] text-[#3b201b] shadow-[0_24px_85px_rgba(20,9,5,0.6)]">
          <Dialog.Close aria-label="Close Christmas offer" className="absolute top-3 right-3 z-20 grid size-9 place-items-center rounded-full border border-white/25 bg-black/20 text-white hover:bg-black/35 focus-visible:outline-2 focus-visible:outline-[#f4d792]">
            <X className="size-4" />
          </Dialog.Close>
          <div className="relative overflow-hidden bg-[#102c25] bg-[radial-gradient(ellipse_at_top,#305244,transparent_68%)] px-4 pt-6 pb-5 text-center text-[#fff4dc]">
            <ChristmasFireworks />
            <span className="relative mx-auto mb-3 grid size-11 place-items-center rounded-full border border-[#e2bc78]/50 bg-[#16382d] text-[#f4d792]">
              <Gift className="size-5" strokeWidth={1.6} />
            </span>
            <Dialog.Title className="relative font-serif text-[clamp(1.6rem,7vw,2.45rem)] leading-tight">
              A gift from Santa
            </Dialog.Title>
            <Dialog.Description className="relative mt-1 text-sm text-[#f5e1b9]">
              A little Christmas sparkle for your jewellery wishlist.
            </Dialog.Description>
          </div>
          <div className="space-y-4 px-4 py-5 text-center sm:px-7">
            {offer ? (
              <>
                <div>
                  <p className="font-serif text-4xl leading-tight text-[#78292c]">
                    {offer.discountType === "PERCENTAGE" ? `${money.format(offer.amount)}%` : `₹${money.format(offer.amount)}`} off
                  </p>
                  <p className="mt-1 text-sm text-[#684b3e]">
                    On orders of ₹{money.format(offer.minimum)} or more
                    {offer.discountType === "PERCENTAGE" && offer.maximum !== null ? ` · Save up to ₹${money.format(offer.maximum)}` : null}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[#c29c61] bg-[#f8ecda] px-3 py-1.5">
                  <code className="select-all font-semibold tracking-[0.18em]">{offer.code}</code>
                  <button type="button" onClick={() => void copyCode(offer.code)} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-[#78292c] px-3 text-xs font-semibold whitespace-nowrap text-white">
                    {copyStatus === "copied" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copyStatus === "copied" ? "Copied" : "Copy code"}
                  </button>
                </div>
                <p aria-live="polite" className="text-xs leading-relaxed text-[#684b3e]">
                  {copyStatus === "manual" ? "Select and copy the code above. " : null}
                  Use at checkout after signing in. Ends {endDate.format(new Date(offer.endsAt))}, IST.
                </p>
              </>
            ) : (
              <p aria-live="polite" className="text-sm text-[#684b3e]">
                {offer === undefined ? "Checking Santa’s offer…" : "Explore our jewellery for Christmas gifting."}
              </p>
            )}
            <Dialog.Close asChild>
              <Link href="/products" className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#16382d] px-4 text-sm font-semibold text-white hover:bg-[#234b3e]">
                Shop jewellery <ArrowRight className="size-4" />
              </Link>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
