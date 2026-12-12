import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth-helpers";
import { getAdminOperationsSnapshot } from "@/actions/admin/operations";
import { AdminOperationsClient } from "@/components/admin/admin-operations-client";

export const metadata: Metadata = {
  title: "Operations, Flags & Moderation | Vidyora Admin",
};

export default async function AdminOperationsPage() {
  await requireAdmin();
  const snapshot = await getAdminOperationsSnapshot();

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-serif text-2xl text-brand">
          Central Operations &amp; Moderation
        </h1>
        <p className="text-sm text-muted-foreground">
          Feature flags, scheduled festive campaigns, Reels/community moderation, real DB usage analytics and audit logs.
        </p>
      </div>
      <AdminOperationsClient initial={snapshot} />
    </div>
  );
}
