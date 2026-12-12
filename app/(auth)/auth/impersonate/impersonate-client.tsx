"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { safeCallbackPath } from "@/lib/auth/callback-url";

export function ImpersonateClient() {
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = searchParams.get("token");
    const next = safeCallbackPath(searchParams.get("next")) || "/";

    if (!token) {
      setError("Missing impersonation token");
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const result = await signIn("impersonate", {
          token,
          redirect: false,
          callbackUrl: next,
        });

        if (cancelled) return;

        if (!result || result.error) {
          setError("Could not login as this user. Token may have expired — try again.");
          return;
        }

        window.location.replace(result.url || next);
      } catch {
        if (!cancelled) {
          setError("Could not login as this user. Please try again.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#faf8f6] px-4">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm">
        {error ? (
          <>
            <h1 className="font-serif text-2xl text-[#8b2e2e]">Login failed</h1>
            <p className="mt-3 text-sm text-muted-foreground">{error}</p>
            <Link
              href="/admin/users"
              className="mt-6 inline-flex rounded-full border border-[#8b2e2e]/30 px-4 py-2 text-sm text-[#8b2e2e]"
            >
              Back to admin
            </Link>
          </>
        ) : (
          <>
            <h1 className="font-serif text-2xl text-neutral-900">
              Switching account…
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Opening this user session in this tab.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
