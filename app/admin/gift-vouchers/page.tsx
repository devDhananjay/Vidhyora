import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import { GiftVoucherForm } from "@/components/admin/gift-voucher-form";
import { giftVoucherPrefix } from "@/lib/coupons/gift-vouchers";
import prisma from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";

export default async function GiftVouchersPage() {
  try { await requireSuperAdmin(); } catch { redirect("/admin"); }
  const vouchers = await prisma.coupon.findMany({
    where: { code: { startsWith: giftVoucherPrefix } },
    orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, code: true, discountValue: true, usageCount: true, expiryDate: true, isActive: true },
  });
  return <main className="space-y-4">
    <h1 className="font-serif text-3xl text-brand">Private gift vouchers</h1>
    <p>Issue a single-use voucher and share the code privately. The recipient signs in and applies it to a bag worth at least ₹1 more than the voucher value.</p>
    <GiftVoucherForm />
    <Link href="/admin/gift-card-refunds" className="text-sm underline">Gift card purchase refunds</Link>
    <h2 className="text-lg font-semibold">Recent vouchers</h2>
    <ul className="divide-y">
      {vouchers.map((voucher) => <li key={voucher.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <span>••••{voucher.code.slice(-5)} · {formatCurrency(Number(voucher.discountValue))}</span>
        <span>{voucher.usageCount ? "Used" : !voucher.isActive ? "Disabled" : voucher.expiryDate <= new Date() ? "Expired" : "Available"}</span>
      </li>)}
    </ul>
  </main>;
}
