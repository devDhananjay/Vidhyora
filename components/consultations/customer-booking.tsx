"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bookVideoAppointment, cancelVideoAppointment } from "@/actions/consultations/appointments";
import { appointmentTime } from "@/lib/consultation/appointments";
import { Button } from "@/components/ui/button";

type Booking = {
  id: string; preferredDate: string; status: string; meetingUrl: string | null; canChange: boolean;
};

export function CustomerBooking({ slots, bookings, phone, canSignIn }: {
  slots: Array<{ id: string; startsAt: string }>;
  bookings: Booking[];
  phone: string;
  canSignIn: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [replaceId, setReplaceId] = useState<string>();
  const [pending, start] = useTransition();

  function run(operation: () => Promise<{ error?: string }>, success: string) {
    setMessage("");
    start(async () => {
      try {
        const result = await operation();
        if (result.error) { setMessage(result.error); return; }
        setMessage(success);
        setReplaceId(undefined);
        router.refresh();
      } catch {
        setMessage("Could not update the appointment. Please try again.");
      }
    });
  }

  return (
    <div className="space-y-5">
      {bookings.length ? (
        <section className="space-y-3">
          <h2 className="font-serif text-xl text-brand">Your appointments</h2>
          {bookings.map((booking) => (
            <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3">
              <p>{appointmentTime(booking.preferredDate)} · {booking.status.toLowerCase()}</p>
              <div className="flex flex-wrap items-center gap-3">
                {booking.meetingUrl && booking.status === "CONFIRMED" ? (
                  <a className="min-h-11 content-center text-brand underline" href={booking.meetingUrl}
                    target="_blank" rel="noreferrer noopener">Open meeting</a>
                ) : null}
                {booking.canChange ? (
                  <>
                    {slots.length ? <Button type="button" variant="outline" disabled={pending}
                      onClick={() => setReplaceId(booking.id)}>Reschedule</Button> : null}
                    <Button type="button" variant="outline" disabled={pending} onClick={() => {
                      if (window.confirm("Cancel this appointment?")) run(() => cancelVideoAppointment(booking.id), "Appointment cancelled.");
                    }}>Cancel appointment</Button>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}
      {!slots.length ? <p className="rounded border p-4">There are no open consultation times. Check back after more slots are published.</p> : null}
      {slots.length && canSignIn ? (
        <form className="max-w-xl space-y-3 rounded border p-4" onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          run(() => bookVideoAppointment({
            slotId: values.get("slotId"), phone: values.get("phone"), notes: values.get("notes"), replaceId,
          }), replaceId ? "New time requested. The meeting link will appear after confirmation." :
            "Appointment requested. The meeting link will appear after confirmation.");
        }}>
          <h2 className="font-serif text-xl text-brand">{replaceId ? "Request a new time" : "Request an appointment"}</h2>
          <label className="block">Available times
            <select name="slotId" required defaultValue="" className="mt-1 block min-h-11 w-full rounded border px-3">
              <option value="" disabled>Choose a time</option>
              {slots.map((slot) => <option key={slot.id} value={slot.id}>{appointmentTime(slot.startsAt)}</option>)}
            </select>
          </label>
          <label className="block">Phone
            <input name="phone" type="tel" required maxLength={20} defaultValue={phone} autoComplete="tel"
              className="mt-1 block min-h-11 w-full rounded border px-3" />
          </label>
          <label className="block">What would you like help with? (optional)
            <textarea name="notes" maxLength={300} rows={3} className="mt-1 block w-full rounded border p-2" />
          </label>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : replaceId ? "Request reschedule" : "Request appointment"}</Button>
          {replaceId ? <Button className="ml-2" type="button" variant="ghost" onClick={() => setReplaceId(undefined)}>Keep existing time</Button> : null}
        </form>
      ) : null}
      <p role="status" className="text-sm">{message}</p>
    </div>
  );
}
