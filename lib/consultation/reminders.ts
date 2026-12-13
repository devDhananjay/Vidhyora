import prisma from "@/lib/prisma";
import { appointmentTime } from "./appointments";

export async function createConsultationReminders(now = new Date()) {
  const nextDay = new Date(now.getTime() + 24 * 60 * 60_000);
  const candidates = await prisma.bridalConsultation.findMany({
    where: {
      slotId: { not: null }, userId: { not: null }, user: { is: { isActive: true } },
      status: "CONFIRMED", preferredDate: { gt: now, lte: nextDay },
    },
    orderBy: { preferredDate: "asc" }, take: 60,
    select: { id: true },
  });
  let sent = 0;
  for (const { id } of candidates) {
    sent += await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "BridalConsultation" WHERE "id" = ${id} FOR UPDATE`;
      const booking = await tx.bridalConsultation.findFirst({
        where: {
          id, slotId: { not: null }, user: { is: { isActive: true } }, status: "CONFIRMED",
          preferredDate: { gt: now, lte: nextDay },
        },
        select: { userId: true, preferredDate: true },
      });
      if (!booking?.userId) return 0;
      const result = await tx.notification.createMany({
        data: {
          id: `consultation-reminder-${id}-${booking.preferredDate.getTime()}`,
          userId: booking.userId, type: "CONSULTATION_REMINDER",
          title: "Your video consultation is coming up",
          body: `Your appointment is scheduled for ${appointmentTime(booking.preferredDate)}. View its latest details before joining.`,
          href: "/video-consultation",
        },
        skipDuplicates: true,
      });
      return result.count;
    });
  }
  return sent;
}
