"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";
import {
  confirmCodOnlinePayment,
  createCodOnlinePayment,
} from "@/actions/orders/pay-cod-online";
import { buildRazorpayCheckoutOptions, loadRazorpayScript } from "@/lib/payments/razorpay-checkout";
import { formatCurrency } from "@/lib/utils";

type PayCodOnlineButtonProps = {
  orderId: string;
  amount: number;
  className?: string;
  size?: "default" | "sm" | "lg" | "icon";
};

export function PayCodOnlineButton({
  orderId,
  amount,
  className,
  size = "lg",
}: PayCodOnlineButtonProps) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);

  async function handlePay() {
    setOpening(true);
    try {
      try {
        await loadRazorpayScript();
      } catch {
        await appAlert("Could not open Razorpay. Please try again.", {
          variant: "error",
        });
        return;
      }

      const result = await createCodOnlinePayment(orderId);
      if (!result.success) {
        await appAlert(result.error || "Could not start payment", {
          variant: "error",
        });
        return;
      }
      if (!result.data?.razorpayOrderId) {
        await appAlert("Could not start payment", {
          variant: "error",
        });
        return;
      }

      const options = buildRazorpayCheckoutOptions({
        key:
          result.data.razorpayKeyId ||
          process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
          "",
        amountPaise: Math.round(result.data.amount * 100),
        orderId: result.data.razorpayOrderId,
        description: `Pay for order · ${formatCurrency(result.data.amount)}`,
        handler: async (response) => {
          const confirmed = await confirmCodOnlinePayment({
            orderId,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          if (confirmed.success) {
            await appAlert("Payment successful. Thank you!", {
              variant: "success",
            });
            router.refresh();
          } else {
            await appAlert(confirmed.error, { variant: "error" });
          }
        },
        onDismiss: () => {
          void appAlert(
            "Payment cancelled. You can still pay on delivery or try again.",
          );
          router.refresh();
        },
      });

      const razorpay = new window.Razorpay(options);
      razorpay.on("payment.failed", () => {
        void appAlert("Payment failed. Please try again.", {
          variant: "error",
        });
      });
      razorpay.open();
    } catch {
      await appAlert("Could not open Razorpay. Please try again.", { variant: "error" });
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button
      type="button"
      className={className}
      size={size}
      onClick={() => void handlePay()}
      disabled={opening}
    >
      <CreditCard className="mr-2 size-4" />
      {opening
        ? "Opening payment..."
        : `Pay online · ${formatCurrency(amount)}`}
    </Button>
  );
}
