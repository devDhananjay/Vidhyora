"use client";

import { useState, useTransition } from "react";
import { StarRating } from "@/components/reviews/star-rating";
import type { ReviewWithUser } from "@/types/review";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ThumbsUp, ThumbsDown, Flag, Store } from "lucide-react";
import { markReviewHelpful } from "@/actions/reviews/mark-helpful";
import { replyToReview } from "@/actions/seller/reply-review";
import { reportContent } from "@/actions/reviews/report-content";
import Image from "next/image";
import { appAlert } from "@/components/shared/app-dialog";

type ReviewCardProps = {
  review: ReviewWithUser;
  isVerified?: boolean;
  canReply?: boolean;
  isSignedIn?: boolean;
};

export function ReviewCard({
  review,
  isVerified = false,
  canReply = false,
  isSignedIn = false,
}: ReviewCardProps) {
  const [isPending, startTransition] = useTransition();
  const [helpfulCount, setHelpfulCount] = useState(review.helpfulCount);
  const [unhelpfulCount, setUnhelpfulCount] = useState(review.unhelpfulCount);
  const [sellerReply, setSellerReply] = useState(review.sellerReply ?? null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState(review.sellerReply?.body ?? "");
  const [reported, setReported] = useState(false);

  const handleHelpful = (helpful: boolean) => {
    startTransition(async () => {
      const formData = new FormData();
      formData.append("reviewId", review.id);
      formData.append("helpful", helpful.toString());

      const result = await markReviewHelpful(formData);

      if (result.success) {
        // Optimistically update counts
        if (helpful) {
          setHelpfulCount((prev) => prev + 1);
        } else {
          setUnhelpfulCount((prev) => prev + 1);
        }
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  };

  const reviewImages = review.images as string[] | null;

  const handleSaveReply = () => {
    const trimmed = replyDraft.trim();
    if (trimmed.length < 3) return;
    startTransition(async () => {
      const result = await replyToReview({ reviewId: review.id, body: trimmed });
      if (result.success) {
        setSellerReply({
          id: result.data.id,
          body: result.data.body,
          createdAt: new Date().toISOString(),
        });
        setReplyOpen(false);
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  };

  const handleReport = () => {
    startTransition(async () => {
      const result = await reportContent({
        targetType: "REVIEW",
        targetId: review.id,
        reason: "Customer flagged review for moderation check",
      });
      if (result.success) {
        setReported(true);
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  };

  return (
    <div className="border-b pb-6 last:border-0">
      <div className="flex items-start gap-4">
        {/* User Avatar */}
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
          {review.user.name?.charAt(0).toUpperCase() || "U"}
        </div>

        <div className="flex-1">
          {/* Header */}
          <div className="mb-2 flex items-center gap-2">
            <span className="font-medium">{review.user.name || "Anonymous"}</span>
            {isVerified && (
              <Badge variant="outline" className="text-xs text-green-600">
                Verified Purchase
              </Badge>
            )}
          </div>

          {/* Rating & Date */}
          <div className="mb-2 flex items-center gap-3">
            <StarRating rating={review.rating} size="sm" />
            <span className="text-sm text-muted-foreground">
              {format(new Date(review.createdAt), "MMM dd, yyyy")}
            </span>
          </div>

          {/* Title */}
          <h4 className="mb-2 font-semibold">{review.title}</h4>

          {/* Comment */}
          <p className="mb-3 text-sm text-muted-foreground">{review.comment}</p>

          {/* Images */}
          {reviewImages && reviewImages.length > 0 && (
            <div className="mb-3 flex gap-2">
              {reviewImages.map((image, index) => (
                <div
                  key={index}
                  className="relative size-20 overflow-hidden rounded border"
                >
                  <Image
                    src={image}
                    alt={`Review image ${index + 1}`}
                    fill
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Helpful Buttons */}
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">
              Was this helpful?
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleHelpful(true)}
              disabled={isPending}
              className="gap-2"
            >
              <ThumbsUp className="size-4" />
              Yes ({helpfulCount})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleHelpful(false)}
              disabled={isPending}
              className="gap-2"
            >
              <ThumbsDown className="size-4" />
              No ({unhelpfulCount})
            </Button>
            {isSignedIn ? (
              <button
                type="button"
                onClick={handleReport}
                disabled={isPending || reported}
                className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive disabled:opacity-60"
              >
                <Flag className="size-3.5" />
                {reported ? "Reported" : "Report"}
              </button>
            ) : null}
          </div>

          {sellerReply ? (
            <div className="mt-4 rounded-xl border border-[#e5d9cc] bg-[#faf8f6] p-3.5 text-sm">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e]">
                <Store className="size-3.5" />
                Response from Seller
              </div>
              <p className="text-neutral-700">{sellerReply.body}</p>
            </div>
          ) : null}

          {canReply ? (
            <div className="mt-3">
              {replyOpen ? (
                <div className="space-y-2">
                  <textarea
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    rows={2}
                    placeholder="Write a polite seller response..."
                    className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[#8b2e2e]"
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isPending || replyDraft.trim().length < 3}
                      onClick={handleSaveReply}
                    >
                      Save Reply
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setReplyOpen(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setReplyOpen(true)}
                  className="text-xs font-medium text-[#8b2e2e] hover:underline"
                >
                  {sellerReply ? "Edit seller reply" : "Reply as seller"}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
