import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import type { Prisma } from "@prisma/client";

export async function emitInAppNotification(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  href?: string;
  metadata?: Prisma.InputJsonValue;
}) {
  return safeSchemaQuery(
    () =>
      prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          href: input.href,
          metadata: input.metadata,
        },
      }),
    null,
  );
}
