// Razorpay payment integration
import { createHmac, timingSafeEqual } from "crypto";

type RazorpayOrderOptions = {
  amount: number; // in paise (₹1 = 100 paise)
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
};

type RazorpayOrder = {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
  created_at: number;
};

type RazorpayVerificationData = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

class RazorpayService {
  private baseUrl = "https://api.razorpay.com/v1";

  private get keyId() {
    return process.env.RAZORPAY_KEY_ID || "";
  }

  private get keySecret() {
    return process.env.RAZORPAY_KEY_SECRET || "";
  }

  private getAuthHeader() {
    if (!this.keyId || !this.keySecret) {
      throw new Error("Razorpay not configured");
    }
    return Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64");
  }

  async createOrder(options: RazorpayOrderOptions): Promise<RazorpayOrder> {
    const auth = this.getAuthHeader();

    const response = await fetch(`${this.baseUrl}/orders`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(options),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Razorpay error: ${error.error?.description || "Unknown error"}`);
    }

    return response.json();
  }

  verifyPaymentSignature(data: RazorpayVerificationData): boolean {
    if (!this.keySecret) {
      throw new Error("Razorpay secret not configured");
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = data;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return false;
    }

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = createHmac("sha256", this.keySecret)
      .update(body)
      .digest("hex");

    const a = Buffer.from(expectedSignature, "utf8");
    const b = Buffer.from(razorpay_signature, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async getPaymentDetails(paymentId: string): Promise<{
    id: string;
    amount: number;
    currency: string;
    status: string;
    order_id?: string | null;
    notes?: Record<string, string> | null;
  }> {
    const auth = this.getAuthHeader();

    const response = await fetch(`${this.baseUrl}/payments/${paymentId}`, {
      headers: {
        Authorization: `Basic ${auth}`,
      },
    });

    if (!response.ok) {
      throw new Error("Failed to fetch payment details");
    }

    return response.json();
  }

  async getOrder(orderId: string): Promise<RazorpayOrder & {
    notes?: Record<string, string> | null;
  }> {
    const auth = this.getAuthHeader();

    const response = await fetch(`${this.baseUrl}/orders/${orderId}`, {
      headers: {
        Authorization: `Basic ${auth}`,
      },
    });

    if (!response.ok) {
      throw new Error("Failed to fetch Razorpay order");
    }

    return response.json();
  }

  async refundPayment(paymentId: string, amountRupees?: number) {
    const auth = this.getAuthHeader();

    const body: { amount?: number; notes?: Record<string, string> } = {};
    if (amountRupees != null) {
      body.amount = Math.round(amountRupees * 100);
    }

    const response = await fetch(
      `${this.baseUrl}/payments/${paymentId}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const description =
        (error as { error?: { description?: string } }).error?.description ??
        "Refund failed";
      throw new Error(`Razorpay error: ${description}`);
    }

    return response.json();
  }
} 

export const razorpayService = new RazorpayService();

export type { RazorpayOrderOptions, RazorpayOrder, RazorpayVerificationData };
