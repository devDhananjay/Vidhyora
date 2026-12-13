"use client";

import { festivalNames } from "@/lib/catalog/seasonal";
import { useState, useTransition } from "react";
import { Calendar, Check, Flag, Shield, Sliders, UserX, X } from "lucide-react";
import {
  createScheduledCampaign,
  moderateReelStatus,
  processAccountDeletionRequest,
  resolveContentReport,
  toggleFeatureFlag,
  type AdminOperationsData,
} from "@/actions/admin/operations";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

export function AdminOperationsClient({
  initial,
}: {
  initial: AdminOperationsData;
}) {
  const [data, setData] = useState<AdminOperationsData>(initial);
  const [title, setTitle] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [pending, startTransition] = useTransition();

  function handleToggleFlag(key: string, nextVal: boolean) {
    startTransition(async () => {
      const res = await toggleFeatureFlag(key, nextVal);
      if (res.success) {
        setData((prev) => ({
          ...prev,
          flags: prev.flags.map((f) =>
            f.key === key ? { ...f, enabled: nextVal } : f,
          ),
        }));
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const festival = String(form.get("festival") ?? "") as keyof typeof festivalNames;
    const seasonal = festival ? {
      slug: festival, title, description: String(form.get("seasonDescription") ?? ""),
      productSlugs: String(form.get("seasonProducts") ?? "").split(/[\s,]+/).filter(Boolean),
      banner: String(form.get("seasonBanner") ?? "").trim() || undefined,
    } : undefined;
    startTransition(async () => {
      const res = await createScheduledCampaign({
        title,
        couponCode: couponCode || undefined,
        seasonal,
        startsAt,
        endsAt,
      });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setTitle("");
      setCouponCode("");
      setStartsAt("");
      setEndsAt("");
      window.location.reload();
    });
  }

  function handleModerateReel(reelId: string, status: "APPROVED" | "REJECTED") {
    startTransition(async () => {
      const res = await moderateReelStatus(reelId, status);
      if (res.success) {
        setData((prev) => ({
          ...prev,
          pendingReels: prev.pendingReels.filter((r) => r.id !== reelId),
        }));
      }
    });
  }

  function handleResolveReport(reportId: string) {
    startTransition(async () => {
      const res = await resolveContentReport(reportId);
      if (res.success) {
        setData((prev) => ({
          ...prev,
          openReports: prev.openReports.filter((r) => r.id !== reportId),
        }));
      }
    });
  }

  function handleDeletion(requestId: string, decision: "COMPLETED" | "REJECTED") {
    startTransition(async () => {
      const res = await processAccountDeletionRequest(requestId, decision);
      if (res.success) {
        setData((prev) => ({
          ...prev,
          deletionRequests: prev.deletionRequests.filter((r) => r.id !== requestId),
        }));
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  return (
    <div className="space-y-8">
      {/* Feature Flags */}
      <section className="rounded-2xl border bg-white p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Sliders className="size-4 text-[#8b2e2e]" />
          Platform Feature Flags
        </h2>
        <div className="mt-4 divide-y">
          {data.flags.map((flag) => (
            <div
              key={flag.key}
              className="flex items-center justify-between gap-4 py-3"
            >
              <div>
                <p className="font-mono text-sm font-semibold">{flag.key}</p>
                <p className="text-xs text-muted-foreground">{flag.description}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={flag.enabled ? "default" : "outline"}
                disabled={pending}
                onClick={() => handleToggleFlag(flag.key, !flag.enabled)}
              >
                {flag.enabled ? "Enabled" : "Disabled"}
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* Scheduled Campaigns */}
      <section className="rounded-2xl border bg-white p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Calendar className="size-4 text-[#8b2e2e]" />
          Scheduled Festive &amp; Offer Campaigns
        </h2>

        <p className="mb-3 text-xs text-neutral-500">Campaign times are in India Standard Time.</p>
        <form
          onSubmit={handleCreateCampaign}
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <input
            type="text"
            required
            placeholder="Campaign Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          />
          <input
            type="text"
            placeholder="Coupon Code (optional)"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            className="h-10 rounded-lg border px-3 text-sm uppercase"
          />
          <input
            type="datetime-local"
            aria-label="Campaign start (IST)"
            required
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          />
          <input
            type="datetime-local"
            aria-label="Campaign end (IST)"
            required
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="h-10 rounded-lg border px-3 text-sm"
          />
          <fieldset className="grid gap-2 rounded border p-3 sm:col-span-full">
            <legend className="px-1 text-sm font-medium">Seasonal collection (optional)</legend>
            <label className="text-sm">Festival
              <select name="festival" className="ml-2 rounded border p-2">
                <option value="">Campaign only</option>
                {Object.entries(festivalNames).map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
              </select>
            </label>
            <label className="text-sm">Collection introduction
              <textarea name="seasonDescription" maxLength={300} className="block w-full rounded border p-2" />
            </label>
            <label className="text-sm">Available product slugs (2–36)
              <textarea name="seasonProducts" className="block w-full rounded border p-2" />
            </label>
            <label className="text-sm">Optional banner image path
              <input name="seasonBanner" className="block w-full rounded border p-2" placeholder="/uploads/homepage/festival.webp" />
            </label>
          </fieldset>
          <Button type="submit" disabled={pending}>
            Schedule Campaign
          </Button>
        </form>

        <div className="mt-4 divide-y text-sm">
          {data.campaigns.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              No scheduled campaigns yet.
            </p>
          ) : (
            data.campaigns.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <span className="font-medium">{c.title}</span>
                  {c.couponCode ? (
                    <span className="ml-2 rounded bg-neutral-100 px-2 py-0.5 font-mono text-xs">
                      {c.couponCode}
                    </span>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {new Date(c.startsAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} →{" "}
                    {new Date(c.endsAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    c.liveNow
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-neutral-100 text-neutral-700"
                  }`}
                >
                  {c.liveNow ? "Active Window" : "Scheduled / Ended"}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Moderation Queues */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border bg-white p-6">
          <h2 className="text-lg font-semibold">Pending Reels Moderation</h2>
          {data.pendingReels.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No pending Reels awaiting moderation.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {data.pendingReels.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl border p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">{r.title}</p>
                    <p className="text-muted-foreground">{r.creatorName}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={pending}
                      onClick={() => handleModerateReel(r.id, "APPROVED")}
                    >
                      <Check className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={pending}
                      onClick={() => handleModerateReel(r.id, "REJECTED")}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border bg-white p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Flag className="size-4 text-[#8b2e2e]" />
            Open Content Reports
          </h2>
          {data.openReports.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No open community, review or reel reports.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {data.openReports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex items-center justify-between gap-3 rounded-xl border p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {rep.targetType} · {rep.targetId}
                    </p>
                    <p className="text-muted-foreground">{rep.reason}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => handleResolveReport(rep.id)}
                  >
                    Resolve
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Pending Account Deletion Requests */}
      <section className="rounded-2xl border bg-white p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <UserX className="size-4 text-[#8b2e2e]" />
          Account Deletion Requests
        </h2>
        {data.deletionRequests.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            No pending privacy / account deletion requests.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {data.deletionRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-xs"
              >
                <div>
                  <p className="font-semibold">{req.userEmail}</p>
                  <p className="text-muted-foreground">
                    {req.reason || "No reason provided"} · Requested{" "}
                    {new Date(req.requestedAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => handleDeletion(req.id, "COMPLETED")}
                  >
                    Anonymize &amp; Close
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => handleDeletion(req.id, "REJECTED")}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Real DB Event Counts & Audit Trail */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border bg-white p-6">
          <h2 className="text-lg font-semibold">Feature Usage Analytics (DB)</h2>
          {data.analyticsCounts.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No recorded AI, Visual Search, or Gift Finder events yet.
            </p>
          ) : (
            <div className="mt-3 divide-y text-sm">
              {data.analyticsCounts.map((e) => (
                <div key={e.eventName} className="flex justify-between py-2">
                  <span className="font-mono text-xs">{e.eventName}</span>
                  <span className="font-semibold">{e.count}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border bg-white p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Shield className="size-4 text-[#8b2e2e]" />
            Admin Audit Log
          </h2>
          {data.auditLogs.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              No admin audit entries recorded yet.
            </p>
          ) : (
            <div className="mt-3 divide-y text-xs">
              {data.auditLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="flex justify-between py-2">
                  <span>
                    <strong>{log.action}</strong> ({log.entityType})
                  </span>
                  <span className="text-muted-foreground">
                    {new Date(log.createdAt).toLocaleDateString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
