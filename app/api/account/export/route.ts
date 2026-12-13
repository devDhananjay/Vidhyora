import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Sign in to export your account data." }, { status: 401, headers: privateHeaders });
  const limit = rateLimit(`account-export:${session.user.id}`, 3, 60 * 60_000);
  if (!limit.ok) {
    return Response.json({ error: "Try again later." }, {
      status: 429, headers: { ...privateHeaders, "Retry-After": String(limit.retryAfterSec) },
    });
  }
  try {
    const profile = await prisma.user.findUnique({
      where: { id: session.user.id, isActive: true },
      select: {
        name: true, email: true, phone: true, createdAt: true,
        addresses: {
          select: { name: true, phone: true, addressLine1: true, addressLine2: true, city: true,
            state: true, country: true, postalCode: true, type: true, label: true, createdAt: true },
        },
        notificationPreference: {
          select: { orderUpdates: true, promotions: true, priceDrops: true, productBackInStock: true },
        },
        wishlist: {
          select: { items: { select: { createdAt: true, product: { select: { slug: true, name: true } } } } },
        },
        orders: {
          orderBy: { createdAt: "desc" },
          select: {
            orderNumber: true, orderStatus: true, paymentStatus: true, subtotal: true, discount: true,
            shippingFee: true, tax: true, total: true, createdAt: true,
            items: { select: { productName: true, sku: true, variantLabel: true, quantity: true, price: true, giftPackaging: true } },
          },
        },
        reviews: { select: { rating: true, title: true, comment: true, createdAt: true, product: { select: { name: true } } } },
        productAlerts: { select: { type: true, active: true, createdAt: true, product: { select: { name: true } } } },
      },
    });
    if (!profile) return Response.json({ error: "Account not found." }, { status: 404, headers: privateHeaders });
    return Response.json({ exportedAt: new Date().toISOString(), currency: "INR", ...profile }, {
      headers: { ...privateHeaders, "Content-Disposition": 'attachment; filename="vidyora-account-data.json"' },
    });
  } catch {
    return Response.json({ error: "Account export is temporarily unavailable." }, { status: 503, headers: privateHeaders });
  }
}
