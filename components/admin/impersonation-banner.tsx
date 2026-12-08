import { auth } from "@/lib/auth";
import { ExitImpersonationButton } from "@/components/admin/exit-impersonation-button";

export async function ImpersonationBanner() {
  const session = await auth();
  if (!session?.impersonator) return null;

  const viewingAs =
    session.user.name?.trim() ||
    session.user.email ||
    "another user";

  return (
    <div className="sticky top-0 z-[100] border-b border-amber-700/30 bg-amber-500 text-amber-950 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
        <p className="min-w-0">
          <span className="font-semibold">Admin view:</span> logged in as{" "}
          <span className="font-semibold">{viewingAs}</span>
          {session.user.email && session.user.name ? (
            <span className="opacity-80"> ({session.user.email})</span>
          ) : null}
        </p>
        <ExitImpersonationButton />
      </div>
    </div>
  );
}
