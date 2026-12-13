"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { appointmentTime } from "@/lib/consultation/appointments";
import { closeConsultationSlot, createConsultationSlot, manageConsultation } from "@/actions/consultations/appointments";
import { Button } from "@/components/ui/button";

type Record = {
  id: string; contact: string; phone: string; name: string; notes: string | null;
  status: string; preferredDate: string; meetingUrl: string | null;
};

export function AdminAppointments({ slots, bookings }: {
  slots: Array<{ id: string; startsAt: string }>; bookings: Record[];
}) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  function run(action: () => Promise<{ error?: string }>, success: string) {
    start(async () => {
      try {
        const result = await action();
        setMessage(result.error || success);
        if (!result.error) router.refresh();
      } catch {
        setMessage("Could not update the consultation.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <p role="status" className="text-sm">{message}</p>
      <form className="flex flex-wrap items-end gap-3 rounded border p-3" onSubmit={(event) => {
        event.preventDefault();
        const date = new FormData(event.currentTarget).get("startsAt");
        run(() => createConsultationSlot(date), "Slot opened.");
      }}>
        <label className="text-sm">New half-hour slot (IST)
          <input name="startsAt" type="datetime-local" step={1800} required className="mt-1 block min-h-11 rounded border p-2" />
        </label>
        <Button disabled={pending} type="submit">Open slot</Button>
      </form>
      <section className="space-y-2">
        <h2 className="font-serif text-xl text-brand">Open times</h2>
        {slots.map((slot) => (
          <div key={slot.id} className="flex flex-wrap items-center gap-3">
            {appointmentTime(slot.startsAt)}
            <Button type="button" size="sm" variant="outline" disabled={pending}
              onClick={() => run(() => closeConsultationSlot(slot.id), "Slot closed.")}>Close slot</Button>
          </div>
        ))}
        {!slots.length ? <p className="text-sm">No open times.</p> : null}
      </section>
      <section className="space-y-3">
        <h2 className="font-serif text-xl text-brand">Consultation requests</h2>
        {bookings.map((booking) => (
          <div key={booking.id} className="space-y-2 rounded border p-4">
            <p className="font-medium">{booking.name} · {appointmentTime(booking.preferredDate)} · {booking.status.toLowerCase()}</p>
            <p className="break-words text-sm">{booking.contact} · {booking.phone}</p>
            {booking.notes ? <p className="break-words text-sm">{booking.notes}</p> : null}
            {["REQUESTED", "CONFIRMED"].includes(booking.status) ? (
              <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
                event.preventDefault();
                const url = new FormData(event.currentTarget).get("meetingUrl");
                run(() => manageConsultation({ id: booking.id, expectedDate: booking.preferredDate, action: "confirm", meetingUrl: url }), "Appointment confirmed.");
              }}>
                <label className="min-w-0 flex-1 text-sm">Private meeting URL
                  <input name="meetingUrl" type="url" required maxLength={500} defaultValue={booking.meetingUrl ?? ""}
                    className="mt-1 block min-h-11 w-full rounded border p-2" placeholder="Google Meet or Zoom" />
                </label>
                <Button type="submit" disabled={pending}>Confirm meeting</Button>
                {booking.status === "CONFIRMED" ? (
                  <Button type="button" variant="outline" disabled={pending}
                    onClick={() => run(() => manageConsultation({ id: booking.id, expectedDate: booking.preferredDate, action: "complete" }), "Appointment completed.")}>Complete</Button>
                ) : null}
                <Button type="button" variant="outline" disabled={pending} onClick={() => {
                  if (window.confirm("Cancel this consultation?")) run(() => manageConsultation({ id: booking.id, expectedDate: booking.preferredDate, action: "cancel" }), "Appointment cancelled.");
                }}>Cancel</Button>
              </form>
            ) : null}
          </div>
        ))}
        {!bookings.length ? <p className="text-sm">No consultation requests.</p> : null}
      </section>
    </div>
  );
}
