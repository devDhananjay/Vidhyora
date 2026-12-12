"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { formatVisitorCount } from "@/lib/visitors/format-count";

const STORAGE_KEY = "vidyora.visitor.deviceId";

function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function VisitorCountBadge() {
  const [formatted, setFormatted] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function ping() {
      try {
        const deviceKey = getOrCreateDeviceId();
        let res = await fetch("/api/visitors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceKey }),
        });
        if (!res.ok) {
          res = await fetch("/api/visitors", { method: "GET" });
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          total?: number;
          formatted?: string;
        };
        if (cancelled) return;
        setFormatted(
          data.formatted ??
            formatVisitorCount(
              typeof data.total === "number" ? data.total : 0,
            ),
        );
      } catch {
        // Keep badge hidden if offline / API unavailable
      }
    }

    void ping();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!formatted) return null;

  return (
    <div className="flex justify-center bg-[#faf8f6] px-4 py-8 print:hidden">
      <div
        className="inline-flex items-center gap-2 rounded-full border border-[#d4e4f0] bg-[#eef5fb] px-4 py-2 text-[13px] leading-none tracking-wide text-[#2a2a3a]"
        aria-live="polite"
      >
        <Users
          className="size-4 shrink-0 text-[#6b9ec4]"
          strokeWidth={1.75}
          aria-hidden
        />
        <span>
          <span className="font-semibold text-[#1c1c28]">{formatted}</span>
          <span className="text-[#5a5a6e]"> visitors so far</span>
        </span>
      </div>
    </div>
  );
}
