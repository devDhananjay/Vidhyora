import { createConsultationReminders } from "@/lib/consultation/reminders";
import { authorizeCronRequest } from "@/lib/security/cron-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = authorizeCronRequest(request);
  if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
  try {
    const reminders = await createConsultationReminders();
    return Response.json({ status: "ok", reminders });
  } catch (error) {
    console.error("Consultation reminder job failed", error);
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
