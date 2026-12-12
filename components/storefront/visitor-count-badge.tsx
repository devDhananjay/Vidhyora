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
    <div className="flex justify-center border-t border-white/10 bg-[#2a0a0e] px-4 py-3 print:hidden">
      <div
        className="inline-flex items-center gap-2 text-[12px] leading-none tracking-wide text-[#f4ece6]/80"
        aria-live="polite"
      >
        <Users
          className="size-3.5 shrink-0 text-[#c5a46e]"
          strokeWidth={1.75}
          aria-hidden
        />
        <span>
          <span className="font-semibold text-[#faf6f0]">{formatted}</span>
          <span> visitors so far</span>
        </span>
      </div>
    </div>
  );
}
