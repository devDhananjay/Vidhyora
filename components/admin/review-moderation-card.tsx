"use client";

import { useTransition } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StarRating } from "@/components/reviews/star-rating";
import { approveReview, rejectReview } from "@/actions/admin/manage-reviews";
import { format } from "date-fns";
import Link from "next/link";
import Image from "next/image";
import { CheckCircle, XCircle } from "lucide-react";
import { appAlert, appConfirm } from "@/components/shared/app-dialog";

type Review = {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  images: unknown;
  status?: string;
  createdAt: Date;
  user: {
    name: string | null;
    email: string;
  };
  product: {
    name: string;
    thumbnail: string | null;
    slug: string;
  };
};

type ReviewModerationCardProps = {
  review: Review;
};

export function ReviewModerationCard({ review }: ReviewModerationCardProps) {
  const [isPending, startTransition] = useTransition();
  const reviewImages = review.images as string[] | null;

  const handleApprove = () => {
    startTransition(async () => {
      const result = await approveReview(review.id);
      if (result.success) {
        await appAlert("Review approved!", { variant: "success" });
        window.location.reload();
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  };

  const handleReject = async () => {
    if (!(await appConfirm("Are you sure you want to reject this review?"))) {
      return;
    }
    startTransition(async () => {
      const result = await rejectReview(review.id);
      if (result.success) {
        await appAlert("Review rejected!", { variant: "success" });
        window.location.reload();
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  };

  return (
    <Card>
      <CardContent className="p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row">
          {/* Product Image */}
          <div className="relative size-16 shrink-0 overflow-hidden rounded sm:size-20">
            {review.product.thumbnail ? (
              <Image
                src={review.product.thumbnail}
                alt={review.product.name}
                fill
                className="object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center bg-muted">
                📦
              </div>
            )}
          </div>

          {/* Review Content */}
          <div className="min-w-0 flex-1 space-y-3">
            {/* Header */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <Link
                  href={`/products/${review.product.slug}`}
                  className="font-semibold hover:text-primary"
                >
                  {review.product.name}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  <span>{review.user.name}</span>
                  <span>•</span>
                  <span>{format(new Date(review.createdAt), "MMM dd, yyyy")}</span>
                </div>
              </div>
              <Badge
                variant="outline"
                className={
                  review.status === "APPROVED"
                    ? "bg-green-50 text-green-700"
                    : review.status === "REJECTED"
                      ? "bg-red-50 text-red-700"
                      : "bg-yellow-50"
                }
              >
                {review.status || "PENDING"}
              </Badge>
            </div>

            {/* Rating */}
            <div>
              <StarRating rating={review.rating} size="sm" />
            </div>

            {/* Title */}
            {review.title && (
              <div className="font-semibold">{review.title}</div>
            )}

            {/* Comment */}
            {review.comment && (
              <p className="text-sm text-muted-foreground">{review.comment}</p>
            )}

            {/* Images */}
            {reviewImages && reviewImages.length > 0 && (
              <div className="flex gap-2">
                {reviewImages.slice(0, 3).map((image, index) => (
                  <div
                    key={index}
                    className="relative size-16 overflow-hidden rounded border"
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

            {/* Actions */}
            <div className="flex flex-wrap gap-2">
              {review.status !== "APPROVED" ? (
                <Button
                  onClick={handleApprove}
                  disabled={isPending}
                  size="sm"
                  className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <CheckCircle className="size-4" />
                  Approve
                </Button>
              ) : null}
              {review.status !== "REJECTED" ? (
                <Button
                  type="button"
                  onClick={handleReject}
                  disabled={isPending}
                  size="sm"
                  className="gap-2 bg-red-600 text-white hover:bg-red-700"
                >
                  <XCircle className="size-4" />
                  Reject
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
