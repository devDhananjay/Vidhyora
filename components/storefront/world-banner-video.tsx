"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

type WorldBannerVideoProps = {
  src: string;
  poster?: string | null;
  className?: string;
  style?: CSSProperties;
  active?: boolean;
  autoPlay?: boolean;
  loop?: boolean;
  onEnded?: () => void;
  priority?: boolean;
  intrinsicMobile?: boolean;
};

export function WorldBannerVideo({
  src,
  poster,
  className,
  style,
  active = true,
  autoPlay = true,
  loop = true,
  onEnded,
  priority = false,
  intrinsicMobile = false,
}: WorldBannerVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [failed, setFailed] = useState(false);
  const [intrinsicRatio, setIntrinsicRatio] = useState<string>();
  const [playing, setPlaying] = useState(false);

  const tryPlay = useCallback(async () => {
    const video = ref.current;
    if (!video || !active) return;
    video.defaultMuted = true;
    video.muted = true;
    try {
      await video.play();
      setNeedsTap(false);
    } catch {
      setNeedsTap(true);
    }
  }, [active]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    setFailed(false);
    setIntrinsicRatio(
      video.videoWidth && video.videoHeight ? `${video.videoWidth} / ${video.videoHeight}` : undefined,
    );
    setNeedsTap(false);
    setPlaying(false);
    if (!active || !autoPlay) {
      video.pause();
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
    <div className={cn(
      "overflow-hidden",
      intrinsicMobile ? "relative w-full md:absolute md:inset-0" : "absolute inset-0",
    )}>
      <video
        ref={ref}
        src={active ? src : undefined}
        muted
        loop={loop}
        playsInline
        poster={poster || undefined}
        preload={priority ? "auto" : "metadata"}
        aria-hidden
        onLoadedMetadata={({ currentTarget: video }) => {
          if (video.videoWidth && video.videoHeight) {
            setIntrinsicRatio(`${video.videoWidth} / ${video.videoHeight}`);
          }
        }}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={onEnded}
        onError={() => setFailed(true)}
        className={cn(
          "pointer-events-none bg-[#29201c]",
          intrinsicMobile
            ? "relative block h-auto w-full max-md:max-h-[min(74svh,32rem)] max-md:object-contain md:absolute md:inset-0 md:h-full md:w-full md:object-cover"
            : "absolute inset-0 h-full w-full object-cover",
          intrinsicMobile && !intrinsicRatio && "max-md:aspect-video",
          className,
        )}
        style={intrinsicMobile && intrinsicRatio ? { ...style, aspectRatio: intrinsicRatio } : style}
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
