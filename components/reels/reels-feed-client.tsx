"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bookmark,
  Film,
  Flag,
  Heart,
  Share2,
  ShoppingBag,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  toggleReelEngagement,
  type ReelFeedItem,
} from "@/actions/reels/manage-reels";
import { addToCart } from "@/actions/cart/add-to-cart";
import { reportContent } from "@/actions/reviews/report-content";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { showActionToast } from "@/components/shared/action-toast";
import { appAlert } from "@/components/shared/app-dialog";
import { formatCurrency } from "@/lib/utils";

function ReelCard({
  reel,
  muted,
  onToggleMute,
  isSignedIn,
}: {
  reel: ReelFeedItem;
  muted: boolean;
  onToggleMute: () => void;
  isSignedIn: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(reel.likedByMe);
  const [saved, setSaved] = useState(reel.savedByMe);
  const [likesCount, setLikesCount] = useState(reel.likesCount);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting && !prefersReducedMotion) {
          void el.play().catch(() => undefined);
        } else {
          el.pause();
        }
      },
      { threshold: 0.6 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  function handleEngage(field: "liked" | "saved") {
    startTransition(async () => {
      const res = await toggleReelEngagement({ reelId: reel.id, field });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      if (field === "liked") {
        setLikesCount((c) => c + (res.data.liked ? 1 : -1));
        setLiked(res.data.liked);
      } else {
        setSaved(res.data.saved);
      }
    });
  }

  function handleAdd(productId: string, variantId: string, name: string) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("productId", productId);
      fd.set("variantId", variantId);
      fd.set("quantity", "1");
      const res = await addToCart(fd);
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${name} to bag`,
          href: "/cart",
          linkLabel: "View bag →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  async function handleShare() {
    const url = `${window.location.origin}/reels#${reel.slug}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      showActionToast({
        message: "Reel link copied",
        href: url,
        linkLabel: "Open",
      });
    }
  }

  function handleReport() {
    startTransition(async () => {
      const res = await reportContent({
        targetType: "REEL",
        targetId: reel.id,
        reason: "Shopper requested moderation review",
      });
      if (res.success) {
        await appAlert("Reel flagged for moderation team.", { variant: "success" });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  return (
    <article
      id={reel.slug}
      className="relative mx-auto flex max-w-md flex-col overflow-hidden rounded-3xl border border-[#e5d9cc] bg-black shadow-lg"
    >
      <div className="relative aspect-[9/14] w-full bg-neutral-950">
        <video
          ref={videoRef}
          src={reel.videoUrl}
          poster={reel.thumbnailUrl || undefined}
          muted={muted}
          loop
          playsInline
          preload="metadata"
          controls
          className="h-full w-full object-cover"
        />

        <div className="absolute right-3 top-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? "Unmute video" : "Mute video"}
            className="flex size-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
          >
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => handleEngage("liked")}
            aria-label="Like reel"
            className="flex flex-col items-center rounded-full bg-black/60 p-2 text-white backdrop-blur-sm"
          >
            <Heart
              className={`size-4 ${liked ? "fill-[#e35d5d] text-[#e35d5d]" : ""}`}
            />
            <span className="mt-0.5 text-[10px]">{likesCount}</span>
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => handleEngage("saved")}
            aria-label="Save reel"
            className="flex size-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
          >
            <Bookmark className={`size-4 ${saved ? "fill-white" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share reel"
            className="flex size-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
          >
            <Share2 className="size-4" />
          </button>
          {isSignedIn ? (
            <button
              type="button"
              disabled={pending}
              onClick={handleReport}
              aria-label="Report reel"
              className="flex size-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
            >
              <Flag className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Tagged Products Drawer */}
      <div className="bg-white p-4">
        <p className="text-[11px] font-semibold text-[#8b2e2e] uppercase">
          {reel.creatorName}
        </p>
        <h2 className="mt-0.5 font-serif text-lg text-[#2b1a16]">{reel.title}</h2>
        {reel.caption ? (
          <p className="mt-1 line-clamp-2 text-xs text-neutral-600">{reel.caption}</p>
        ) : null}

        {reel.products.length > 0 ? (
          <div className="mt-3 space-y-2 border-t border-neutral-100 pt-3">
            {reel.products.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#faf8f6] p-2"
              >
                <Link
                  href={`/products/${p.slug}`}
                  className="flex min-w-0 flex-1 items-center gap-2.5"
                >
                  <div className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-white">
                    {p.image ? (
                      <Image src={p.image} alt={p.name} fill className="object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#2b1a16]">
                      {p.name}
                    </p>
                    <p className="text-xs font-bold text-[#8b2e2e]">
                      {formatCurrency(p.price)}
                    </p>
                  </div>
                </Link>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleAdd(p.id, p.variantId, p.name)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#8b2e2e] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#702222]"
                >
                  <ShoppingBag className="size-3" />
                  Bag
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

export function ReelsFeedClient({
  reels,
  isSignedIn,
}: {
  reels: ReelFeedItem[];
  isSignedIn: boolean;
}) {
  const [muted, setMuted] = useState(true);

  if (reels.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-[#e5d9cc] bg-white p-14 text-center">
        <Film className="mx-auto size-10 text-[#8b2e2e]/50" />
        <h2 className="mt-3 font-serif text-2xl text-[#2b1a16]">
          Vidyora Shoppable Reels Coming Alive
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-neutral-600">
          Verified sellers and Vidyora stylists publish moderated product try-on videos here.
          Explore our <Link href="/products" className="font-semibold text-[#8b2e2e] underline">live catalogue</Link> or try on pieces in <Link href="/virtual-try-on" className="font-semibold text-[#8b2e2e] underline">Vidyora Mirror</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {reels.map((reel) => (
        <ReelCard
          key={reel.id}
          reel={reel}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          isSignedIn={isSignedIn}
        />
      ))}
    </div>
  );
}
