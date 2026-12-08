import { formatCurrency } from "@/lib/utils";
import type { OrderWithDetails } from "@/types/order";
import { MapPin, CreditCard } from "lucide-react";
import {
  canPayCodOrderOnline,
  getPaymentProviderLabel,
  paymentProviderFrom,
} from "@/lib/orders/order-utils";
import { PaymentStatusBadge } from "@/components/orders/payment-status-badge";
import { PayCodOnlineButton } from "@/components/orders/pay-cod-online-button";

type OrderSummaryCardProps = {
  order: OrderWithDetails;
  razorpayEnabled?: boolean;
};

export function OrderSummaryCard({
  order,
  razorpayEnabled = true,
}: OrderSummaryCardProps) {
  const showPayOnline =
    razorpayEnabled &&
    canPayCodOrderOnline({
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      payments: order.payments,
    });

  return (
    <div className="space-y-6">
      {/* Price Details */}
      <div className="rounded-xl border p-6">
        <h3 className="mb-4 font-semibold">Price Details</h3>
        <div className="space-y-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatCurrency(Number(order.subtotal))}</span>
          </div>

          {Number(order.discount) > 0 && (
            <div className="flex justify-between text-green-600">
              <span>Discount</span>
              <span>-{formatCurrency(Number(order.discount))}</span>
            </div>
          )}

          <div className="flex justify-between">
            <span className="text-muted-foreground">Delivery</span>
            <span>
              {Number(order.shippingFee) > 0
                ? formatCurrency(Number(order.shippingFee))
                : "FREE"}
            </span>
          </div>

          {Number(order.giftPackagingFee) > 0 ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Gift packaging</span>
              <span>{formatCurrency(Number(order.giftPackagingFee))}</span>
            </div>
          ) : null}

          <div className="flex justify-between">
            <span className="text-muted-foreground">Tax (GST)</span>
            <span>{formatCurrency(Number(order.tax))}</span>
          </div>

          <div className="border-t pt-3">
            <div className="flex justify-between text-base font-semibold">
              <span>Total</span>
              <span>{formatCurrency(Number(order.total))}</span>
            </div>
          </div>
        </div>
      </div>

      {order.occasionNote || order.giftMessage ? (
        <div className="rounded-xl border p-6">
          <h3 className="mb-4 font-semibold">Gift details</h3>
          <div className="space-y-3 text-sm">
            {order.occasionNote ? (
              <div>
                <p className="text-muted-foreground">Occasion</p>
                <p className="mt-0.5 font-medium text-neutral-900">
                  {order.occasionNote}
                </p>
              </div>
            ) : null}
            {order.giftMessage ? (
              <div>
                <p className="text-muted-foreground">Gift message</p>
                <p className="mt-0.5 whitespace-pre-line text-neutral-900">
                  {order.giftMessage}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Delivery Address */}
      <div className="rounded-xl border p-6">
        <div className="mb-4 flex items-center gap-2 font-semibold">
          <MapPin className="size-5" />
          <h3>Delivery Address</h3>
        </div>
        <div className="text-sm">
          <p className="font-medium">{order.shippingAddress.name}</p>
          <p className="mt-1">{order.shippingAddress.addressLine1}</p>
          {order.shippingAddress.addressLine2 && (
            <p>{order.shippingAddress.addressLine2}</p>
          )}
          <p>
            {order.shippingAddress.city}, {order.shippingAddress.state} -{" "}
            {order.shippingAddress.postalCode}
          </p>
          <p className="mt-2 text-muted-foreground">
            Phone: {order.shippingAddress.phone}
          </p>
        </div>
      </div>

      {/* Payment Method */}
      <div className="rounded-xl border p-6">
        <div className="mb-4 flex items-center gap-2 font-semibold">
          <CreditCard className="size-5" />
          <h3>Payment</h3>
        </div>
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Status</span>
            <PaymentStatusBadge
              status={order.paymentStatus}
              provider={paymentProviderFrom(order.payments)}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Method</span>
            <span className="font-medium">
              {getPaymentProviderLabel(paymentProviderFrom(order.payments))}
            </span>
          </div>
          {showPayOnline ? (
            <div className="border-t pt-3">
              <PayCodOnlineButton
                orderId={order.id}
                amount={Number(order.total)}
                className="w-full"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Pay now with UPI / card — no need to keep cash ready.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
