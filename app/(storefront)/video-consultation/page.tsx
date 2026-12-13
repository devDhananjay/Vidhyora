import Link from "next/link";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import { safeMeetingLink } from "@/lib/consultation/appointments";
import { CustomerBooking } from "@/components/consultations/customer-booking";

export const dynamic = "force-dynamic";
export const metadata = publicPageMetadata({
  title: "Video Jewellery Consultation", description: "Request a private video appointment for help choosing or styling jewellery.",
  path: "/video-consultation",
});

export default async function VideoConsultationPage() {
  const session = await auth();
  const userId = session?.user?.id;
  const now = new Date();
  const [slots, bookings, account] = await Promise.all([
    prisma.consultationSlot.findMany({
      where: { active: true, startsAt: { gt: now }, consultation: null },
      orderBy: { startsAt: "asc" }, take: 50,
      select: { id: true, startsAt: true },
    }),
    userId ? prisma.bridalConsultation.findMany({
      where: { userId }, orderBy: { preferredDate: "desc" }, take: 15,
      select: { id: true, status: true, preferredDate: true, slotId: true, meetingUrl: true },
    }) : [],
    userId ? prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }) : null,
  ]);

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-10">
      <h1 className="font-serif text-3xl text-brand">Video jewellery consultation</h1>
      <p>Request time with VIDYORA for help choosing pieces, putting together a look or planning wedding jewellery.</p>
      {!userId && slots.length ? (
        <Link href="/login?callbackUrl=%2Fvideo-consultation" className="inline-flex min-h-11 items-center rounded bg-brand px-4 text-white">
          Sign in to book
        </Link>
      ) : null}
      <CustomerBooking canSignIn={Boolean(userId)} phone={account?.phone ?? ""}
        slots={slots.map((slot) => ({ id: slot.id, startsAt: slot.startsAt.toISOString() }))}
        bookings={bookings.map(({ id, status, preferredDate, slotId, meetingUrl }) => ({
          id, status, preferredDate: preferredDate.toISOString(),
          meetingUrl: status === "CONFIRMED" && meetingUrl ? safeMeetingLink(meetingUrl) : null,
          canChange: !!slotId && preferredDate > now && ["REQUESTED", "CONFIRMED"].includes(status),
        }))} />
    </main>
  );
}
