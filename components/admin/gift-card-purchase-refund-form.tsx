"use client";

import { useActionState } from "react";
import { manageGiftCardPurchaseRefund } from "@/actions/admin/gift-card-purchase-refunds";
import { Button } from "@/components/ui/button";

export function GiftCardPurchaseRefundForm({ cardId, requestId, canRefund }: {
  cardId: string;
  requestId?: string;
  canRefund: boolean;
}) {
  const [state, action, pending] = useActionState(manageGiftCardPurchaseRefund, {});
  return <form action={action} className="space-y-2">
    <input type="hidden" name="cardId" value={cardId} />
    {requestId && <input type="hidden" name="requestId" value={requestId} />}
    <div className="flex flex-wrap items-end gap-2">
      <Button variant="outline" size="sm" name="intent" value="refresh" formNoValidate disabled={pending}>Check Razorpay status</Button>
      {requestId && <Button variant="outline" size="sm" name="intent" value="resume" formNoValidate disabled={pending}>Resume saved request</Button>}
      {canRefund && !requestId && <>
        <label className="text-sm">
          Refund amount in ₹
          <input className="ml-2 w-28 rounded-md border bg-white px-2 py-1" type="number" name="amount" min="0.01" max="5000" step="0.01" required disabled={pending} />
        </label>
        <Button size="sm" name="intent" value="request" disabled={pending}>Refund original payment</Button>
      </>}
    </div>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.message && <p role="status" className="text-sm">{state.message}</p>}
  </form>;
}
