"use server";

import type { OrderStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getActingSeller } from "@/lib/seller-context";

export async function getSellerOrders(filters?: {
  status?: string;
  search?: string;
}) {
  try {
    const acting = await getActingSeller();
    if (!acting) {
      return [];
    }

    const orderWhere: Prisma.OrderWhereInput = {};
    if (filters?.status) {
      orderWhere.orderStatus = filters.status as OrderStatus;
    }
    if (filters?.search) {
      orderWhere.orderNumber = {
        contains: filters.search,
        mode: "insensitive",
      };
    }

    const where: Prisma.OrderItemWhereInput = {
      sellerId: acting.sellerUserId,
      ...(Object.keys(orderWhere).length > 0 ? { order: orderWhere } : {}),
    };

    const orderItems = await prisma.orderItem.findMany({
      where,
      include: {
        order: {
          include: {
            user: {
              select: {
                name: true,
                email: true,
              },
            },
            payments: true,
          },
        },
        product: {
          select: {
            name: true,
            thumbnail: true,
            slug: true,
          },
        },
        variant: {
          select: {
            sku: true,
            attributes: true,
          },
        },
      },
      orderBy: {
        order: {
          createdAt: "desc",
        },
      },
    });

    return orderItems;
  } catch (error) {
    console.error("Get seller orders error:", error);
    return [];
  }
}

export async function getSellerOrderById(orderItemId: string) {
  try {
    const acting = await getActingSeller();
    if (!acting) {
      return null;
    }

    const orderItem = await prisma.orderItem.findFirst({
      where: {
        id: orderItemId,
        sellerId: acting.sellerUserId,
      },
      include: {
        order: {
          include: {
            user: {
              select: {
                name: true,
                email: true,
                phone: true,
              },
            },
            payments: true,
            shipments: true,
          },
        },
        product: {
          select: {
            name: true,
            thumbnail: true,
            slug: true,
          },
        },
        variant: {
          select: {
            sku: true,
            attributes: true,
          },
        },
      },
    });

    return orderItem;
  } catch (error) {
    console.error("Get seller order by ID error:", error);
    return null;
  }
}
