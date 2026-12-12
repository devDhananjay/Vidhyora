import type { Metadata } from "next";
import { requireSeller } from "@/lib/auth-helpers";
import { getSellerStaff } from "@/actions/seller/staff";
import { StaffManager } from "@/components/seller/staff-manager";

export const metadata: Metadata = {
  title: "Team & Staff Roles | Vidyora Seller",
};

export default async function SellerStaffPage() {
  await requireSeller();
  const staff = await getSellerStaff();

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-serif text-2xl text-brand">
          Seller Team &amp; Permissions
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage authorized store staff scoped strictly to your own seller inventory and fulfillment.
        </p>
      </div>
      <StaffManager initial={staff} />
    </div>
  );
}
