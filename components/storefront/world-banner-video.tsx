"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

type WorldBannerVideoProps = {
  src: string;
  poster?: string | null;
  showFallbackUntilPlaying?: boolean;
  className?: string;
  style?: CSSProperties;
  active?: boolean;
  autoPlay?: boolean;
  loop?: boolean;
  onEnded?: () => void;
  priority?: boolean;
};

export function WorldBannerVideo({
  src,
  poster,
  showFallbackUntilPlaying = false,
  className,
  style,
  active = true,
  autoPlay = true,
  loop = true,
  onEnded,
  priority = false,
}: WorldBannerVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);

  const tryPlay = useCallback(async () => {
    const video = ref.current;
    if (!video || !active) return;
    video.defaultMuted = true;
    video.muted = true;
    if (!video.getAttribute("src")) video.src = src;
    try {
      await video.play();
      setNeedsTap(false);
    } catch {
      setNeedsTap(true);
    }
  }, [active, src]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    setFailed(false);
    setNeedsTap(false);
    setPlaying(false);
    if (!active || !autoPlay) {
      video.pause();
      if (video.getAttribute("src")) {
        video.removeAttribute("src");
        video.load();
      }
      return;
    }

    if (typeof IntersectionObserver === "undefined") {
      void tryPlay();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void tryPlay();
      else video.pause();
    }, { threshold: 0.2 });
    observer.observe(video);
    return () => observer.disconnect();
  }, [active, autoPlay, src, tryPlay]);

  return (
    <div className="absolute inset-0 overflow-hidden">
      <video
        ref={ref}
        muted
        loop={loop}
        playsInline
        poster={poster || undefined}
        preload={active && autoPlay && priority ? "auto" : "none"}
        aria-hidden
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={onEnded}
        onError={() => setFailed(true)}
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full bg-[#243b34]",
          showFallbackUntilPlaying && !playing && "opacity-0",
          className,
        )}
        style={style}
      />

      {active && !failed && (needsTap || (!autoPlay && !playing)) ? (
        <button
          type="button"
          aria-label="Play video"
          onClick={() => void tryPlay()}
          className="absolute inset-0 z-20 flex items-center justify-center"
        >
          <span className="flex size-11 items-center justify-center rounded-full border border-[#ead9c4] bg-white/95 text-brand shadow-sm sm:size-12">
            <Play className="size-5 fill-current" strokeWidth={1.5} />
          </span>
        </button>
      ) : null}
    </div>
  );
}
