import { Suspense } from "react";
import { ImpersonateClient } from "./impersonate-client";

export default function ImpersonateAuthPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#faf8f6] px-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm">
            <h1 className="font-serif text-2xl text-neutral-900">
              Switching account…
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">Please wait.</p>
          </div>
        </div>
      }
    >
      <ImpersonateClient />
    </Suspense>
  );
}
