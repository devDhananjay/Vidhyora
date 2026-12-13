"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { claimDigitalGiftCard, confirmGiftCardPurchase, refreshGiftCardPayment, startGiftCardPurchase } from "@/actions/gifting/digital-gift-cards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildRazorpayCheckoutOptions, loadRazorpayScript } from "@/lib/payments/razorpay-checkout";
import { formatCurrency } from "@/lib/utils";

export function GiftCardForms({ values }: { values: readonly number[] }) {
  const router = useRouter();
  const [value, setValue] = useState(values[0]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      <form className="space-y-3 rounded-lg border p-4" onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setStatus("");
        try {
          await loadRazorpayScript();
          const result = await startGiftCardPurchase(value);
          if ("error" in result) {
            setStatus(result.error ?? "Gift card purchases are currently unavailable.");
            setBusy(false);
            return;
          }
          const checkout = new window.Razorpay(buildRazorpayCheckoutOptions({
            ...result,
            description: "Vidyora Digital Gift Card",
            handler: async (response) => {
              try {
                const confirmed = await confirmGiftCardPurchase(response);
                setStatus(confirmed.error ?? "Gift card ready. You can share it from your gift card history.");
              } catch {
                setStatus("Check your gift card history for payment confirmation.");
              } finally {
                setBusy(false);
                router.refresh();
              }
            },
            onDismiss: () => {
              setBusy(false);
              router.refresh();
            },
          }));
          checkout.open();
        } catch {
          setStatus("Could not open gift card checkout. Try again shortly.");
          setBusy(false);
        }
      }}>
        <label className="block font-medium" htmlFor="gift-card-value">Gift card amount</label>
        <select id="gift-card-value" className="w-full rounded-md border bg-white p-2" value={value} onChange={(event) => setValue(Number(event.target.value))}>
          {values.map((amount) => <option value={amount} key={amount}>{formatCurrency(amount)}</option>)}
        </select>
        <Button disabled={busy}>Buy gift card</Button>
      </form>
      <form className="space-y-3 rounded-lg border p-4" onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setStatus("");
        try {
          const result = await claimDigitalGiftCard(code);
          setStatus(result.error ?? "Gift card added to your account.");
          if (!result.error) setCode("");
          router.refresh();
        } catch {
          setStatus("Could not claim this gift card. Try again shortly.");
        } finally {
          setBusy(false);
        }
      }}>
        <label className="block font-medium" htmlFor="gift-card-code">Gift card code</label>
        <Input id="gift-card-code" required value={code} onChange={(event) => setCode(event.target.value)} maxLength={38} autoComplete="off" />
        <Button disabled={busy} variant="outline">Claim gift card</Button>
      </form>
      <p className="text-sm sm:col-span-2" role="status">{status}</p>
    </div>
  );
}


export function CheckGiftCardPayment({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  return (
    <div className="mt-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
        setBusy(true);
        setStatus("");
        try {
          const result = await refreshGiftCardPayment(id);
          if (result.error) setStatus(result.error);
          else router.refresh();
        } catch {
          setStatus("Could not check this payment. Try again shortly.");
        } finally {
          setBusy(false);
        }
      }}>{busy ? "Checking…" : "Check payment status"}</Button>
      {status && <p className="mt-1" role="status">{status}</p>}
    </div>
  );
}
