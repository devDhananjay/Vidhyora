"use client";

import { useState } from "react";
import { LogIn } from "lucide-react";
import { createImpersonationLink } from "@/actions/admin/impersonate-user";
import { Button } from "@/components/ui/button";
import { appAlert, appConfirm } from "@/components/shared/app-dialog";

type ImpersonateUserButtonProps = {
  userId: string;
  userLabel: string;
  disabled?: boolean;
};

export function ImpersonateUserButton({
  userId,
  userLabel,
  disabled,
}: ImpersonateUserButtonProps) {
  const [isPending, setIsPending] = useState(false);

  async function handleClick() {
    // Confirm must run outside startTransition — otherwise the dialog
    // setState is deferred and never paints (deadlock on "Opening…").
    const ok = await appConfirm(
      `Open ${userLabel} in a new tab? That tab will be logged in as them. This admin tab stays as-is until you refresh.`,
      { confirmLabel: "Open in new tab", cancelLabel: "Cancel" },
    );
    if (!ok) return;

    setIsPending(true);
    try {
      const result = await createImpersonationLink(userId);
      if (!result.success) {
        await appAlert(result.error || "Could not start login-as user", {
          variant: "error",
        });
        return;
      }

      // Do not pass "noopener" in features — it makes window.open return null
      // even when the tab opens, which falsely triggers the popup-blocked alert.
      const opened = window.open(result.data.url, "_blank");
      if (!opened) {
        window.location.assign(result.data.url);
      }
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => void handleClick()}
      disabled={disabled || isPending}
      className="gap-2 rounded-full border-[#8b2e2e]/30 text-[#8b2e2e] hover:bg-[#8b2e2e]/5"
    >
      <LogIn className="size-4" />
      {isPending ? "Opening…" : "Login as user"}
    </Button>
  );
}
