"use client";

import { useState, useTransition } from "react";
import { issueGiftVoucher } from "@/actions/admin/gift-vouchers";

export function GiftVoucherForm() {
  const [status, setStatus] = useState("");
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  return <form className="space-y-3 rounded border p-4" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      setCode("");
      setStatus("");
      try {
        const result = await issueGiftVoucher({ value: Number(form.get("value")), validDays: Number(form.get("validDays")) });
        if (result.error) setStatus(result.error);
        else { setCode(result.code ?? ""); setStatus("Voucher issued."); }
      } catch { setStatus("Could not issue the voucher."); }
    });
  }}>
    <div className="flex flex-wrap gap-3">
      <label className="grid gap-1 text-sm">Gift value (₹)
        <input name="value" type="number" required min={100} max={10000} step={1} className="rounded border p-2" />
      </label>
      <label className="grid gap-1 text-sm">Valid for (days)
        <input name="validDays" type="number" required min={30} max={365} defaultValue={90} className="rounded border p-2" />
      </label>
    </div>
    <button type="submit" disabled={pending} className="min-h-11 rounded bg-brand px-4 text-white">Issue private voucher</button>
    <div role="status">{status}
      {code ? <p className="break-all font-mono font-semibold">{code}</p> : null}
    </div>
  </form>;
}
