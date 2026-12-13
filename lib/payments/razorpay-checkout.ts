import { BRAND_DISPLAY_NAME, BRAND_LOGO_SRC } from "@/lib/constants";
import { getSiteUrl } from "@/lib/site-url";

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: unknown) => void) => void;
    };
  }
}

const CHECKOUT_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
let pendingCheckoutScript: Promise<void> | undefined;

export function loadRazorpayScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Checkout requires a browser"));
  if (window.Razorpay) return Promise.resolve();
  if (pendingCheckoutScript) return pendingCheckoutScript;

  const script = document.createElement("script");
  script.src = CHECKOUT_SCRIPT_URL;
  script.async = true;
  pendingCheckoutScript = new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      if (window.Razorpay) {
        resolve();
      } else {
        script.remove();
        reject(new Error("Failed to load Razorpay Checkout"));
      }
    };
    const timeout = setTimeout(finish, 15_000);
    script.onload = finish;
    script.onerror = finish;
    document.body.appendChild(script);
  }).finally(() => { pendingCheckoutScript = undefined; });
  return pendingCheckoutScript;
}

/** Absolute brand logo URL for Razorpay Checkout header. */
export function razorpayCheckoutImageUrl() {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${BRAND_LOGO_SRC}`;
  }
  return `${getSiteUrl()}${BRAND_LOGO_SRC}`;
}

export function razorpayCheckoutTheme() {
  return {
    color: "#8b2e2e",
  } as const;
}

/**
 * Prefer UPI (incl. QR / collect) first. Actual availability still depends on
 * Razorpay account payment-method settings (live vs test).
 */
export function razorpayCheckoutMethodConfig() {
  return {
    upi: true,
    card: true,
    netbanking: true,
    wallet: true,
    emi: false,
    paylater: true,
  } as const;
}

export function buildRazorpayCheckoutOptions(input: {
  key: string;
  amountPaise: number;
  orderId: string;
  description?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  handler: (response: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void | Promise<void>;
  onDismiss?: () => void;
}) {
  return {
    key: input.key,
    amount: input.amountPaise,
    currency: "INR",
    name: BRAND_DISPLAY_NAME,
    description: input.description || "Jewellery order",
    image: razorpayCheckoutImageUrl(),
    order_id: input.orderId,
    prefill: input.prefill,
    method: razorpayCheckoutMethodConfig(),
    config: {
      display: {
        sequence: ["block.upi", "block.card", "block.netbanking", "block.wallet"],
        preferences: {
          show_default_blocks: true,
        },
      },
    },
    handler: input.handler,
    modal: {
      ondismiss: input.onDismiss,
      confirm_close: true,
    },
    theme: razorpayCheckoutTheme(),
  };
}
