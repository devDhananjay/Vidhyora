import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import { AdminAppointments } from "@/components/consultations/admin-appointments";

export default async function ConsultationsAdmin() {
  try { await requireSuperAdmin(); } catch { redirect("/admin"); }

  const [slots, bookings] = await Promise.all([
    prisma.consultationSlot.findMany({
      where: { active: true, startsAt: { gt: new Date() }, consultation: null },
      orderBy: { startsAt: "asc" }, take: 60,
      select: { id: true, startsAt: true },
    }),
    prisma.bridalConsultation.findMany({
      orderBy: [{ preferredDate: "desc" }, { id: "asc" }], take: 60,
      select: { id: true, name: true, email: true, phone: true, notes: true, preferredDate: true, status: true, meetingUrl: true },
    }),
  ]);
  return (
    <main className="space-y-5">
      <h1 className="font-serif text-3xl text-brand">Video consultations</h1>
      <AdminAppointments slots={slots.map((slot) => ({ id: slot.id, startsAt: slot.startsAt.toISOString() }))}
        bookings={bookings.map((booking) => ({
          ...booking, contact: booking.email, preferredDate: booking.preferredDate.toISOString(),
        }))} />
    </main>
  );
}
