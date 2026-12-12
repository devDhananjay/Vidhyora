"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Flag, Heart, Plus, Sparkles } from "lucide-react";
import {
  likeCommunityLook,
  postCommunityLook,
  type CommunityLookItem,
} from "@/actions/community/manage-looks";
import { reportContent } from "@/actions/reviews/report-content";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";
import { formatCurrency } from "@/lib/utils";

export function CommunityGallery({
  initialLooks,
  isSignedIn,
}: {
  initialLooks: CommunityLookItem[];
  isSignedIn: boolean;
}) {
  const [looks, setLooks] = useState(initialLooks);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [pending, startTransition] = useTransition();

  function handlePost(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await postCommunityLook({
        title,
        caption: caption || undefined,
        imageUrl,
        productIds: [],
      });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setLooks((prev) => [
        {
          id: res.data.id,
          authorName: "You",
          title,
          caption: caption || null,
          imageUrl,
          likesCount: 0,
          createdAt: new Date().toISOString(),
          products: [],
        },
        ...prev,
      ]);
      setTitle("");
      setCaption("");
      setImageUrl("");
      setShowForm(false);
    });
  }

  function handleLike(id: string) {
    startTransition(async () => {
      const res = await likeCommunityLook(id);
      if (res.success) {
        setLooks((prev) =>
          prev.map((l) =>
            l.id === id ? { ...l, likesCount: res.data.likesCount } : l,
          ),
        );
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  function handleReport(id: string) {
    startTransition(async () => {
      const res = await reportContent({
        targetType: "COMMUNITY_LOOK",
        targetId: id,
        reason: "Flagged by customer for review",
      });
      if (res.success) {
        await appAlert("Thank you — reported for moderation review.", {
          variant: "success",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5d9cc] bg-white p-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e] uppercase">
            <Sparkles className="size-3.5" />
            Vidyora Community
          </span>
          <h1 className="mt-1 font-serif text-3xl text-[#2b1a16]">
            Styled by Real Vidyora Customers
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            See how shoppers pair everyday anti-tarnish staples and festive sets in real life.
          </p>
        </div>

        {isSignedIn ? (
          <Button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-full bg-[#8b2e2e] text-white hover:bg-[#702222]"
          >
            <Plus className="mr-1.5 size-4" />
            Share Your Look
          </Button>
        ) : (
          <Link
            href="/login?callbackUrl=/community"
            className="rounded-full border border-[#8b2e2e] px-5 py-2.5 text-xs font-semibold text-[#8b2e2e] hover:bg-[#f6ebe8]"
          >
            Sign in to Share
          </Link>
        )}
      </div>

      {showForm ? (
        <form
          onSubmit={handlePost}
          className="grid gap-4 rounded-2xl border border-[#e5d9cc] bg-white p-5 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Look Title *
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Black Saree & Gold Hoops"
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Photo URL *
            </label>
            <input
              type="url"
              required
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Styling Note
            </label>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Share which occasion you styled these for..."
              className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending}>
              Publish Look
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {looks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#e5d9cc] bg-white p-12 text-center">
          <Sparkles className="mx-auto size-8 text-[#8b2e2e]/50" />
          <p className="mt-3 font-medium text-[#2b1a16]">
            Be the first customer to showcase your Vidyora styling look
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Community looks submitted by verified shoppers appear here — zero fabricated photos.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {looks.map((look) => (
            <article
              key={look.id}
              className="overflow-hidden rounded-2xl border border-neutral-200 bg-white"
            >
              <div className="relative aspect-[4/5] w-full bg-[#faf8f6]">
                <Image
                  src={look.imageUrl}
                  alt={look.title}
                  fill
                  className="object-cover"
                />
              </div>
              <div className="p-4">
                <p className="text-xs font-semibold text-[#8b2e2e]">
                  {look.authorName}
                </p>
                <h2 className="mt-0.5 font-serif text-lg text-[#2b1a16]">
                  {look.title}
                </h2>
                {look.caption ? (
                  <p className="mt-1 text-xs text-neutral-600">{look.caption}</p>
                ) : null}

                {look.products.length > 0 ? (
                  <div className="mt-3 space-y-1 border-t border-neutral-100 pt-2.5">
                    {look.products.map((p) => (
                      <Link
                        key={p.id}
                        href={`/products/${p.slug}`}
                        className="flex items-center justify-between text-xs text-[#2b1a16] hover:text-[#8b2e2e]"
                      >
                        <span className="truncate">{p.name}</span>
                        <span className="shrink-0 font-semibold">
                          {formatCurrency(p.price)}
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : null}

                <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-3">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleLike(look.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#8b2e2e]"
                  >
                    <Heart className="size-3.5" />
                    {look.likesCount}
                  </button>
                  {isSignedIn ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => handleReport(look.id)}
                      className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-red-600"
                    >
                      <Flag className="size-3.5" />
                      Report
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
