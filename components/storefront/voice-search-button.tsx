"use client";

import { Mic } from "lucide-react";
import { cn } from "@/lib/utils";

export const SEARCH_ICON_BUTTON_CLASS =
  "inline-grid size-9 shrink-0 place-items-center rounded-full text-brand transition-colors hover:bg-brand/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand md:size-8";

type VoiceSearchButtonProps = {
  listening: boolean;
  onToggle: () => void;
};

export function VoiceSearchButton({
  listening,
  onToggle,
}: VoiceSearchButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={listening ? "Stop voice search" : "Search with voice"}
      aria-pressed={listening}
      title={listening ? "Listening… tap to stop" : "Voice search"}
      className={cn(SEARCH_ICON_BUTTON_CLASS, listening && "bg-brand/10")}
    >
      <Mic
        aria-hidden
        strokeWidth={1.75}
        className={cn("size-[18px]", listening && "motion-safe:animate-pulse")}
      />
    </button>
  );
}
