"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  analyticsPreferenceKey, analyticsReadyEvent, analyticsSettingsEvent, applyAnalyticsConsent,
  safeAnalyticsPath, sendStorefrontEvent, storefrontAnalyticsConfig,
} from "@/lib/analytics/storefront";

type Preference = "allow" | "decline" | null;

export function StorefrontAnalytics() {
  const path = usePathname();
  const configured = Boolean(storefrontAnalyticsConfig());
  const onStorefront = Boolean(path && safeAnalyticsPath(path));
  const [preference, setPreference] = useState<Preference>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!configured) return;
    try {
      const stored = localStorage.getItem(analyticsPreferenceKey);
      if (stored === "allow" || stored === "decline") setPreference(stored);
    } catch {
      // The preference can still be set for this visit.
    }
    setReady(true);
    const show = () => setOpen(true);
    window.addEventListener(analyticsSettingsEvent, show);
    return () => window.removeEventListener(analyticsSettingsEvent, show);
  }, [configured]);

  useEffect(() => {
    const allowed = onStorefront && preference === "allow";
    applyAnalyticsConsent(allowed);
    if (allowed) {
      sendStorefrontEvent("page_view");
      window.dispatchEvent(new Event(analyticsReadyEvent));
    }
  }, [path, onStorefront, preference]);

  function update(choice: Exclude<Preference, null>) {
    try { localStorage.setItem(analyticsPreferenceKey, choice); } catch { /* per-visit preference */ }
    setPreference(choice);
    setOpen(false);
    applyAnalyticsConsent(onStorefront && choice === "allow");
  }

  if (!configured || !ready || (!open && (!onStorefront || preference !== null))) return null;

  return (
    <section aria-label="Analytics preferences" className="fixed inset-x-3 bottom-20 z-50 max-w-md rounded-xl border bg-background p-4 text-sm shadow-lg sm:bottom-4 sm:left-4">
      <h2 className="font-semibold">Analytics preferences</h2>
      <p className="my-2 text-muted-foreground">Optional analytics help us understand how the shop is used. You can change your choice from the footer.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="min-h-11 rounded-md border px-3" onClick={() => update("decline")}>Decline analytics</button>
        <button type="button" className="min-h-11 rounded-md bg-brand px-3 text-white" onClick={() => update("allow")}>Allow analytics</button>
        <Link className="px-2 underline" href="/privacy-policy">Privacy Policy</Link>
      </div>
    </section>
  );
}

export function AnalyticsPreferencesLink() {
  if (!storefrontAnalyticsConfig()) return null;
  return (
    <button type="button" className="text-left underline underline-offset-4" onClick={() => window.dispatchEvent(new Event(analyticsSettingsEvent))}>
      Analytics preferences
    </button>
  );
}
