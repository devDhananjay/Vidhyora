"use client";

import { useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
import {
  addSellerStaffMember,
  toggleSellerStaffStatus,
  type SellerStaffRow,
} from "@/actions/seller/staff";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

export function StaffManager({ initial }: { initial: SellerStaffRow[] }) {
  const [staff, setStaff] = useState(initial);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"CATALOGUE" | "FULFILLMENT" | "MANAGER">(
    "CATALOGUE",
  );
  const [pending, startTransition] = useTransition();

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await addSellerStaffMember({ email, role });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setStaff((prev) => [
        res.data,
        ...prev.filter((s) => s.id !== res.data.id),
      ]);
      setEmail("");
    });
  }

  function handleToggle(id: string, nextActive: boolean) {
    startTransition(async () => {
      const res = await toggleSellerStaffStatus(id, nextActive);
      if (res.success) {
        setStaff((prev) =>
          prev.map((s) => (s.id === id ? { ...s, isActive: nextActive } : s)),
        );
      }
    });
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-5"
      >
        <div className="min-w-[220px] flex-1">
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Registered Team Member Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teammate@example.com"
            className="h-10 w-full rounded-lg border px-3 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Permission Role
          </label>
          <select
            value={role}
            onChange={(e) =>
              setRole(e.target.value as "CATALOGUE" | "FULFILLMENT" | "MANAGER")
            }
            className="h-10 rounded-lg border px-3 text-sm"
          >
            <option value="CATALOGUE">Catalogue Manager</option>
            <option value="FULFILLMENT">Order Fulfillment</option>
            <option value="MANAGER">Store Manager</option>
          </select>
        </div>
        <Button type="submit" disabled={pending}>
          <UserPlus className="mr-1.5 size-4" />
          Add Staff Member
        </Button>
      </form>

      <div className="rounded-2xl border bg-white p-5">
        <h2 className="font-semibold">Authorized Seller Staff</h2>
        {staff.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No store team members added yet.
          </p>
        ) : (
          <div className="mt-4 divide-y">
            {staff.map((member) => (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-medium">
                    {member.name || member.email} ({member.role})
                  </p>
                  <p className="text-xs text-muted-foreground">{member.email}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={member.isActive ? "outline" : "default"}
                  disabled={pending}
                  onClick={() => handleToggle(member.id, !member.isActive)}
                >
                  {member.isActive ? "Revoke Access" : "Re-activate"}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
