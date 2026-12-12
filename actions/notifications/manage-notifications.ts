"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { ActionResult } from "@/lib/utils";

export type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAt: string;
};

export async function getMyNotifications(limit = 20): Promise<{
  items: NotificationRow[];
  unreadCount: number;
}> {
  const session = await auth();
  if (!session?.user?.id) {
    return { items: [], unreadCount: 0 };
  }

  return safeSchemaQuery(
    async () => {
      const [rows, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where: { userId: session.user.id },
          orderBy: { createdAt: "desc" },
          take: Math.min(Math.max(1, limit), 50),
        }),
        prisma.notification.count({
          where: { userId: session.user.id, isRead: false },
        }),
      ]);

      return {
        items: rows.map((r) => ({
          id: r.id,
          type: r.type,
          title: r.title,
          body: r.body,
          href: r.href,
          isRead: r.isRead,
          createdAt: r.createdAt.toISOString(),
        })),
        unreadCount,
      };
    },
    { items: [], unreadCount: 0 },
  );
}

export async function markNotificationsRead(
  notificationId?: string,
): Promise<ActionResult<{ updated: number }>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  try {
    const res = await safeSchemaQuery(
      () =>
        prisma.notification.updateMany({
          where: {
            userId: session.user.id,
            isRead: false,
            ...(notificationId ? { id: notificationId } : {}),
          },
          data: {
            isRead: true,
            readAt: new Date(),
          },
        }),
      { count: 0 },
    );

    revalidatePath("/account/notifications");
    return { success: true, data: { updated: res.count } };
  } catch (error) {
    console.error("markNotificationsRead error:", error);
    return { success: false, error: "Failed to update notifications" };
  }
}
