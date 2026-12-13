"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth, requireSuperAdmin } from "@/lib/auth-helpers";
import { parseAppointmentTime, safeMeetingLink } from "@/lib/consultation/appointments";
import prisma from "@/lib/prisma";
import { rateLimit } from "@/lib/security/rate-limit";

const selection = z.object({
  slotId: z.string().cuid(),
  replaceId: z.string().cuid().optional(),
  phone: z.string().trim().regex(/^[+\d][\d ()-]{8,19}$/),
  notes: z.string().trim().max(300).optional(),
});

function refreshAppointments() {
  revalidatePath("/video-consultation");
  revalidatePath("/admin/consultations");
}

export async function bookVideoAppointment(value: unknown) {
  const { user } = await requireAuth();
  if (!rateLimit(`consultation:${user.id}`, 8, 60 * 60_000).ok) return { error: "Please wait before booking again." };
  const parsed = selection.safeParse(value);
  if (!parsed.success) return { error: "Choose an available slot and enter a valid phone number." };
  const { slotId, replaceId, phone, notes } = parsed.data;
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "ConsultationSlot" WHERE "id" = ${slotId} FOR UPDATE`;
      const slot = await tx.consultationSlot.findFirst({
        where: { id: slotId, active: true, startsAt: { gt: new Date() }, consultation: null },
        select: { id: true, startsAt: true },
      });
      if (!slot) return { error: "That time is no longer available. Choose another slot." };
      const active = await tx.bridalConsultation.findFirst({
        where: { userId: user.id, slotId: { not: null }, preferredDate: { gt: new Date() }, status: { in: ["REQUESTED", "CONFIRMED"] } },
        select: { id: true, status: true },
      });
      if (replaceId) {
        if (!active || active.id !== replaceId) return { error: "This booking is unavailable for rescheduling." };
        const update = await tx.bridalConsultation.updateMany({
          where: { id: active.id, userId: user.id, status: active.status, preferredDate: { gt: new Date() } },
          data: { slotId, preferredDate: slot.startsAt, phone, notes, status: "REQUESTED", meetingUrl: null },
        });
        return update.count ? { success: true } : { error: "The booking changed. Please refresh." };
      }
      if (active) return { error: "Reschedule or cancel your existing video appointment first." };
      const owner = await tx.user.findUnique({ where: { id: user.id, isActive: true }, select: { name: true, email: true } });
      if (!owner) return { error: "Your account is unavailable." };
      await tx.bridalConsultation.create({ data: {
        userId: user.id, slotId, preferredDate: slot.startsAt, name: owner.name || "VIDYORA customer", email: owner.email,
        phone, notes,
      } });
      return { success: true };
    });
    if (result.success) refreshAppointments();
    return result;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "That time is no longer available. Choose another slot." };
    }
    console.error("Video appointment booking failed", error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "unexpected error");
    return { error: "Could not save your video appointment." };
  }
}

export async function cancelVideoAppointment(value: unknown) {
  const { user } = await requireAuth();
  const result = z.string().cuid().safeParse(value);
  if (!result.success) return { error: "Invalid appointment." };
  const cancelled = await prisma.bridalConsultation.updateMany({
    where: { id: result.data, userId: user.id, preferredDate: { gt: new Date() }, status: { in: ["REQUESTED", "CONFIRMED"] } },
    data: { status: "CANCELLED", slotId: null, meetingUrl: null },
  });
  if (!cancelled.count) return { error: "This appointment is no longer available for cancellation." };
  refreshAppointments();
  return { success: true };
}

export async function createConsultationSlot(value: unknown) {
  await requireSuperAdmin();
  const startsAt = typeof value === "string" ? parseAppointmentTime(value) : null;
  const now = Date.now();
  if (!startsAt || startsAt.getTime() <= now + 30 * 60_000 || startsAt.getTime() > now + 90 * 24 * 60 * 60_000) {
    return { error: "Choose a future half-hour slot within the next 90 days." };
  }
  try {
    await prisma.consultationSlot.upsert({
      where: { startsAt }, create: { startsAt }, update: { active: true },
    });
    refreshAppointments();
    return { success: true };
  } catch {
    return { error: "The slot could not be saved." };
  }
}

export async function closeConsultationSlot(value: unknown) {
  await requireSuperAdmin();
  const result = z.string().cuid().safeParse(value);
  if (!result.success) return { error: "Invalid slot." };
  const closed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ConsultationSlot" WHERE "id" = ${result.data} FOR UPDATE`;
    return tx.consultationSlot.updateMany({
      where: { id: result.data, consultation: null }, data: { active: false },
    });
  });
  if (!closed.count) return { error: "Cancel or reschedule the booking before closing this slot." };
  refreshAppointments();
  return { success: true };
}

export async function manageConsultation(value: unknown) {
  await requireSuperAdmin();
  const parsed = z.object({
    id: z.string().cuid(), expectedDate: z.string().datetime(), action: z.enum(["confirm", "cancel", "complete"]),
    meetingUrl: z.string().max(500).optional(),
  }).safeParse(value);
  if (!parsed.success) return { error: "Invalid appointment update." };
  const { id, expectedDate, action, meetingUrl } = parsed.data;
  const url = action === "confirm" ? safeMeetingLink(meetingUrl?.trim() ?? "") : null;
  if (action === "confirm" && !url) return { error: "Enter a Google Meet or Zoom meeting link." };

  try {
    const result = await prisma.bridalConsultation.updateMany({
      where: {
        id,
        status: action === "complete" ? "CONFIRMED" : { in: ["REQUESTED", "CONFIRMED"] },
        preferredDate: { equals: new Date(expectedDate), ...(action === "confirm" ? { gt: new Date() } : {}) },
      },
      data: {
        status: action === "confirm" ? "CONFIRMED" : action === "cancel" ? "CANCELLED" : "COMPLETED",
        meetingUrl: url, ...(action === "cancel" ? { slotId: null } : {}),
      },
    });
    if (!result.count) return { error: "The appointment state has changed. Refresh to review." };
    refreshAppointments();
    return { success: true };
  } catch (error) {
    console.error("Consultation update failed", error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "unexpected error");
    return { error: "Could not update this appointment." };
  }
}
