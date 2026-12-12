"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DEFAULT_HOMEPAGE_CONFIG } from "@/lib/content/homepage-defaults";
import type { HomepageHeroSlide } from "@/lib/validations/homepage";
import { BRAND_DISPLAY_NAME } from "@/lib/constants";
import { MediaFill } from "@/components/storefront/media-fill";
import { isVideoUrl } from "@/lib/media/is-video-url";
import { cn } from "@/lib/utils";

/** Image slides auto-advance after this many ms. */
const IMAGE_SLIDE_MS = 4000;
/** Safety net if a video never fires `ended` (approx 10s videos + buffer). */
const VIDEO_FALLBACK_MS = 12000;

function renderSlideTitle(slide: HomepageHeroSlide) {
  if (slide.titleMode === "script") {
    return (
      <span className="font-script text-[clamp(2.6rem,6vw,4.75rem)] leading-none text-white">
        {slide.titleLines.join(" ")}
      </span>
    );
  }

  if (slide.titleMode === "stacked") {
    const [first, ...rest] = slide.titleLines;
    return (
      <span className="text-white">
        <span className="block font-serif text-[clamp(1.6rem,3.4vw,2.6rem)] tracking-[0.04em]">
          {first}
        </span>
        {rest.map((line) => (
          <span
            key={line}
            className="mt-1 block font-script text-[clamp(2.8rem,6.5vw,5rem)] leading-[0.9]"
          >
            {line}
          </span>
        ))}
      </span>
    );
  }

  return (
    <span className="font-serif text-[clamp(1.85rem,4vw,3.4rem)] leading-tight tracking-[0.02em] text-white">
      {slide.titleLines.join(" ")}
      <span className="ml-1 inline-block text-[0.55em] align-super text-white/90">
        ✦
      </span>
    </span>
  );
}

type HeroBannerSliderProps = {
  slides?: HomepageHeroSlide[];
};

export function HeroBannerSlider({
  slides = DEFAULT_HOMEPAGE_CONFIG.hero.slides,
}: HeroBannerSliderProps) {
  const [active, setActive] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const slideCount = slides.length;
  const activeSlide = slides[active];
  const activeIsVideo = activeSlide ? isVideoUrl(activeSlide.image) : false;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const goNext = useCallback(() => {
    if (slideCount === 0) return;
    setActive((current) => (current + 1) % slideCount);
  }, [slideCount]);

  const go = useCallback(
    (delta: number) => {
      if (slideCount === 0) return;
      setActive((current) => (current + delta + slideCount) % slideCount);
    },
    [slideCount],
  );

  // Image slides: timed advance. Video slides: wait for `ended` (+ fallback).
  useEffect(() => {
    if (slideCount <= 1 || reduceMotion) return;

    if (activeIsVideo) {
      const fallback = window.setTimeout(goNext, VIDEO_FALLBACK_MS);
      return () => window.clearTimeout(fallback);
    }

    const timer = window.setTimeout(goNext, IMAGE_SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [active, activeIsVideo, slideCount, reduceMotion, goNext]);

  if (slideCount === 0) return null;

  return (
    <section
      className="relative w-full overflow-hidden bg-[#5c7a6a]"
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        if (touchStartX.current == null) return;
        const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = endX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(delta) > 40) {
          go(delta < 0 ? 1 : -1);
        }
      }}
    >
      {/* Desktop frame = 10:3 — upload media at 1920×576 for a perfect fit */}
      <div className="relative aspect-[8/7] w-full min-h-[196px] sm:aspect-[5/2] sm:min-h-[210px] md:aspect-[10/3] md:min-h-[238px] lg:min-h-[280px]">
        <div
          className="flex h-full transition-transform duration-700 ease-in-out"
          style={{ transform: `translateX(-${active * 100}%)` }}
        >
          {slides.map((slide, index) => {
            const isMediaOnly = slide.layout === "mediaOnly";
            const isVideo = isVideoUrl(slide.image);
            return (
              <div
                key={slide.id}
                className="relative h-full w-full shrink-0 bg-[#5c7a6a]"
                aria-hidden={index !== active}
              >
                <MediaFill
                  src={slide.image}
                  alt={slide.alt}
                  priority={index === 0}
                  quality={95}
                  className="object-cover object-center"
                  sizes="100vw"
                  play={index === active}
                  videoLoop={!isVideo ? true : false}
                  onVideoEnded={
                    index === active && isVideo ? goNext : undefined
                  }
                />

                {!isMediaOnly ? (
                  <>
                    {slide.contentAlign === "right" ? (
                      <div
                        className={cn(
                          "absolute inset-y-0 right-0 hidden sm:block",
                          slide.panelClassName,
                        )}
                        style={{ backgroundColor: slide.panelColor }}
                      />
                    ) : (
                      <div
                        className={cn(
                          "absolute inset-y-0 right-0 hidden bg-gradient-to-l from-black/50 via-black/30 to-transparent sm:block",
                          slide.panelClassName,
                        )}
                      />
                    )}

                    <div className="absolute inset-x-0 bottom-0 flex w-full items-end justify-center bg-gradient-to-t from-black/55 via-black/25 to-transparent px-4 pb-8 pt-10 sm:inset-y-0 sm:right-0 sm:left-auto sm:w-[50%] sm:items-center sm:overflow-hidden sm:bg-none sm:px-6 sm:pb-0 sm:pt-0 md:w-[48%] md:px-8 lg:px-12">
                      <div className="flex max-w-md flex-col items-center text-center">
                        <Image
                          src="/brand/vidyora-monogram-clear.png"
                          alt={BRAND_DISPLAY_NAME}
                          width={120}
                          height={120}
                          className="h-10 w-10 object-contain drop-shadow-md sm:h-14 sm:w-14 md:h-20 md:w-20 lg:h-24 lg:w-24"
                          unoptimized
                        />
                        <p className="mt-1 font-serif text-[10px] tracking-[0.14em] text-white sm:mt-1 sm:text-sm md:text-base lg:text-lg">
                          {BRAND_DISPLAY_NAME}
                        </p>
                        {slide.eyebrow ? (
                          <p className="mt-1 text-[8px] tracking-[0.35em] text-white/85 uppercase sm:mt-1.5 sm:text-[10px]">
                            {slide.eyebrow}
                          </p>
                        ) : null}
                        <div className="mt-1.5 sm:mt-2 md:mt-3">
                          {renderSlideTitle(slide)}
                        </div>
                        <p
                          className={cn(
                            "mt-1 max-w-xs text-[11px] text-white/90 sm:mt-2 sm:text-sm md:text-[15px]",
                            slide.id === "joy-of-dressing" && "italic",
                          )}
                        >
                          {slide.subtitle}
                        </p>
                        <Link
                          href={slide.ctaHref}
                          tabIndex={index === active ? undefined : -1}
                          className={cn(
                            "mt-2.5 inline-flex shrink-0 px-5 py-2 text-[10px] tracking-[0.22em] uppercase transition sm:mt-4 sm:px-7 sm:py-2.5 sm:text-xs md:mt-5",
                            slide.ctaClassName,
                          )}
                        >
                          {slide.cta}
                        </Link>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous banner"
          className="absolute top-1/2 left-2 z-20 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#8b2e2e] shadow-md backdrop-blur-sm transition hover:bg-white md:left-4 md:size-14"
        >
          <ChevronLeft className="size-6 md:size-7" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next banner"
          className="absolute top-1/2 right-2 z-20 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#8b2e2e] shadow-md backdrop-blur-sm transition hover:bg-white md:right-4 md:size-14"
        >
          <ChevronRight className="size-6 md:size-7" strokeWidth={2} />
        </button>

        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 sm:bottom-5">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              aria-label={`Go to slide ${index + 1}`}
              onClick={() => setActive(index)}
              className={cn(
                "h-2 rounded-full transition-all",
                index === active
                  ? "w-8 bg-white"
                  : "w-2 bg-white/55 hover:bg-white/85",
              )}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
