"use client";

import { useState, useTransition } from "react";
import { ShieldAlert, Trash2 } from "lucide-react";
import {
  cancelAccountDeletion,
  requestAccountDeletion,
  type DeletionRequestState,
} from "@/actions/account/request-deletion";
import { Button } from "@/components/ui/button";
import { appAlert, appConfirm } from "@/components/shared/app-dialog";

type PrivacyDeletionPanelProps = {
  initialRequest: DeletionRequestState;
};

export function PrivacyDeletionPanel({
  initialRequest,
}: PrivacyDeletionPanelProps) {
  const [request, setRequest] = useState<DeletionRequestState>(initialRequest);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  async function handleRequest() {
    const confirmed = await appConfirm(
      "We retain mandatory tax invoices for completed orders as required by Indian law, while anonymizing personal profile details and disabling your account once processed.",
      {
        title: "Request account deletion?",
        confirmLabel: "Submit deletion request",
      },
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await requestAccountDeletion(reason);
      if (result.success) {
        setRequest(result.data);
        setReason("");
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  }

  function handleCancel() {
    startTransition(async () => {
      const result = await cancelAccountDeletion();
      if (result.success) {
        setRequest(null);
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">Your Data &amp; Privacy Controls</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
            You can request removal of your profile, saved addresses, uploaded outfit images,
            and marketing data at any time. Active orders must finish delivery or return processing
            first.
          </p>
        </div>
      </div>

      <div className="rounded-xl border p-4">
        <h3 className="font-medium">Download account data</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Includes profile, saved addresses, preferences, wishlist, orders, reviews and product alerts.
        </p>
        <a className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline"
          href="/api/account/export" download>Download JSON</a>
      </div>
      {request ? (
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 text-sm">
          <p className="font-semibold text-red-900">
            Deletion Request Status: {request.status}
          </p>
          <p className="mt-1 text-xs text-red-800">
            Submitted on{" "}
            {new Date(request.requestedAt).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
            {request.reason ? ` · "${request.reason}"` : ""}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={handleCancel}
            className="mt-3"
          >
            Withdraw Request
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <label
            htmlFor="deletion-reason"
            className="block text-sm font-medium text-[#2b1a16]"
          >
            Optional reason for leaving
          </label>
          <textarea
            id="deletion-reason"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Let us know how Vidyora can improve (optional)..."
            className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#8b2e2e]"
          />
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={handleRequest}
            className="gap-2"
          >
            <Trash2 className="size-4" />
            {pending ? "Submitting..." : "Request Account Deletion"}
          </Button>
        </div>
      )}
    </div>
  );
}
