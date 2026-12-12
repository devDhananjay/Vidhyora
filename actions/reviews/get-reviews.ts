"use server";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { requireAuth } from "@/lib/auth-helpers";
import { isPlatformAdmin } from "@/lib/roles";
import { calculateReviewStats } from "@/lib/reviews/review-utils";
import type { ReviewWithUser, ReviewStats, ReviewFilters } from "@/types/review";

export async function getProductReviews(
  productId: string,
  filters: ReviewFilters = {},
): Promise<{ reviews: ReviewWithUser[]; stats: ReviewStats }> {
  try {
    const where: Prisma.ReviewWhereInput = {
      productId,
      status: "APPROVED",
    };

    if (filters.rating) {
      where.rating = filters.rating;
    }

    if (filters.verified) {
      where.orderItemId = { not: "" };
    }

    if (filters.withImages) {
      where.images = { not: [] };
    }

    let orderBy: Prisma.ReviewOrderByWithRelationInput = { createdAt: "desc" };

    if (filters.sortBy === "helpful") {
      orderBy = { helpfulCount: "desc" };
    } else if (filters.sortBy === "rating-high") {
      orderBy = { rating: "desc" };
    } else if (filters.sortBy === "rating-low") {
      orderBy = { rating: "asc" };
    }

    // Fetch reviews
    const reviews = await prisma.review.findMany({
      where,
      include: {
        user: {
          select: {
            name: true,
            image: true,
          },
        },
      },
      orderBy,
      take: 50, // Limit for performance
    });

    // Get all reviews for stats (not filtered)
    const [allReviews, replies] = await Promise.all([
      prisma.review.findMany({
        where: {
          productId,
          status: "APPROVED",
        },
        select: { rating: true },
      }),
      reviews.length > 0
        ? safeSchemaQuery(
            () =>
              prisma.reviewReply.findMany({
                where: { reviewId: { in: reviews.map((r) => r.id) } },
                select: { id: true, reviewId: true, body: true, createdAt: true },
              }),
            [],
          )
        : Promise.resolve([]),
    ]);

    const replyMap = new Map(replies.map((r) => [r.reviewId, r]));
    const enrichedReviews: ReviewWithUser[] = reviews.map((review) => {
      const reply = replyMap.get(review.id);
      return {
        ...review,
        sellerReply: reply
          ? { id: reply.id, body: reply.body, createdAt: reply.createdAt }
          : null,
      };
    });

    const stats = calculateReviewStats(allReviews);

    return {
      reviews: enrichedReviews,
      stats,
    };
  } catch (error) {
    console.error("Get product reviews error:", error);
    return {
      reviews: [],
      stats: {
        averageRating: 0,
        totalReviews: 0,
        ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    };
  }
}

export async function getUserReviews(userId: string): Promise<ReviewWithUser[]> {
  try {
    const session = await requireAuth();
    if (session.user.id !== userId && !isPlatformAdmin(session.user.role)) {
      return [];
    }

    const reviews = await prisma.review.findMany({
      where: { userId },
      include: {
        user: {
          select: {
            name: true,
            image: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return reviews as ReviewWithUser[];
  } catch (error) {
    console.error("Get user reviews error:", error);
    return [];
  }
}
