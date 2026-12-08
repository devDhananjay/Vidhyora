"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { createExitImpersonationLink } from "@/actions/admin/impersonate-user";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

export function ExitImpersonationButton() {
  const [isPending, setIsPending] = useState(false);

  async function handleClick() {
    setIsPending(true);
    try {
      const result = await createExitImpersonationLink();
      if (!result.success) {
        await appAlert(result.error || "Could not exit", {
          variant: "error",
        });
        return;
      }
      window.location.assign(result.data.url);
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={isPending}
      className="h-8 shrink-0 border-amber-900/30 bg-white/80 text-amber-950 hover:bg-white"
      onClick={() => void handleClick()}
    >
      <LogOut className="mr-1.5 size-3.5" />
      {isPending ? "Exiting…" : "Exit to admin"}
    </Button>
  );
}
