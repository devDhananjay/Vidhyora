"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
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
      <span className="font-script text-[clamp(2.6rem,6vw,4.75rem)] leading-none text-brand sm:text-white">
        {slide.titleLines.join(" ")}
      </span>
    );
  }

  if (slide.titleMode === "stacked") {
    const [first, ...rest] = slide.titleLines;
    return (
      <span className="text-brand sm:text-white">
        <span className="block font-serif text-[clamp(1.6rem,3.4vw,2.6rem)] leading-tight tracking-[0.04em]">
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
    <span className="font-serif text-[clamp(1.85rem,4vw,3.4rem)] leading-tight tracking-[0.02em] text-brand sm:text-white">
      {slide.titleLines.join(" ")}
      <span className="ml-1 inline-block text-[0.55em] align-super text-[#946e41] sm:text-white/90">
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
      aria-label="Featured collections"
      className="relative mx-3 mt-2 overflow-hidden rounded-2xl border border-border/70 bg-[#faf4ec] shadow-[0_6px_24px_rgba(43,26,22,0.06)] sm:mx-0 sm:mt-0 sm:w-full sm:rounded-none sm:border-0 sm:bg-[#5c7a6a] sm:shadow-none"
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
      <div className="relative w-full sm:aspect-[5/2] sm:min-h-[210px] md:aspect-[10/3] md:min-h-[238px] lg:min-h-[280px]">
        <div
          className="flex transition-transform duration-700 ease-in-out motion-reduce:transition-none sm:h-full"
          style={{ transform: `translateX(-${active * 100}%)` }}
        >
          {slides.map((slide, index) => {
            const isMediaOnly = slide.layout === "mediaOnly";
            const isVideo = isVideoUrl(slide.image);
            return (
              <div
                key={slide.id}
                className="relative flex w-full shrink-0 flex-col sm:h-full sm:bg-[#5c7a6a]"
                aria-hidden={index !== active}
              >
                <div className={cn(
                  "relative aspect-[4/3] w-full overflow-hidden bg-[#5c7a6a] sm:absolute sm:inset-0 sm:aspect-auto",
                  isMediaOnly && "flex-1 max-sm:bg-[#281c19]",
                )}>
                  <MediaFill
                    src={slide.image}
                    alt={slide.alt}
                    priority={index === 0}
                    quality={95}
                    className={cn(
                      "object-cover object-left sm:object-center",
                      isMediaOnly && "max-sm:object-contain max-sm:object-center",
                    )}
                    sizes="(max-width: 639px) calc(100vw - 32px), 100vw"
                    play={index === active}
                    videoLoop={!isVideo}
                    onVideoEnded={
                      index === active && isVideo && !reduceMotion ? goNext : undefined
                    }
                  />
                </div>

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

                    <div className={cn(
                      "flex w-full flex-1 items-center justify-center px-4 pt-4 sm:absolute sm:inset-y-0 sm:right-0 sm:w-[50%] sm:overflow-hidden sm:px-6 sm:py-0 md:w-[48%] md:px-8 lg:px-12",
                      slideCount > 1 ? "pb-8" : "pb-5",
                    )}>
                      <div className="flex max-w-md flex-col items-center text-center">
                        <Image
                          src="/brand/vidyora-monogram-clear.png"
                          alt={BRAND_DISPLAY_NAME}
                          width={120}
                          height={120}
                          className="hidden object-contain drop-shadow-md sm:block sm:h-14 sm:w-14 md:h-20 md:w-20 lg:h-24 lg:w-24"
                          unoptimized
                        />
                        <p className="mt-1 hidden font-serif tracking-[0.14em] text-white sm:block sm:text-sm md:text-base lg:text-lg">
                          {BRAND_DISPLAY_NAME}
                        </p>
                        {slide.eyebrow ? (
                          <p className="text-[10px] font-medium tracking-[0.24em] text-[#805939] uppercase sm:mt-1.5 sm:tracking-[0.35em] sm:text-white/85">
                            {slide.eyebrow}
                          </p>
                        ) : null}
                        <div className="mt-1.5 sm:mt-2 md:mt-3">
                          {renderSlideTitle(slide)}
                        </div>
                        <p
                          className={cn(
                            "mt-1 max-w-xs text-sm leading-snug text-[#6b5246] sm:mt-2 sm:text-white/90 md:text-[15px]",
                            slide.id === "joy-of-dressing" && "italic",
                          )}
                        >
                          {slide.subtitle}
                        </p>
                        <Link
                          href={slide.ctaHref}
                          tabIndex={index === active ? undefined : -1}
                          className={cn(
                            "mt-3 inline-flex shrink-0 items-center px-5 py-2 text-xs tracking-[0.16em] uppercase transition max-sm:min-h-11 max-sm:rounded-full max-sm:bg-brand max-sm:font-semibold max-sm:text-white sm:mt-4 sm:px-7 sm:py-2.5 sm:tracking-[0.22em] md:mt-5",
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

        {slideCount > 1 ? (
          <div className="pointer-events-none absolute bottom-1 left-1/2 z-20 flex max-w-full -translate-x-1/2 items-center justify-center rounded-full bg-[#faf4ec]/90 px-2 py-1 sm:bottom-3 sm:bg-transparent">
            {slides.map((slide, index) => (
              <span
                key={slide.id}
                aria-hidden
                className={cn(
                  "mx-0.5 h-1.5 rounded-full transition-all sm:h-2",
                  index === active
                    ? "w-6 bg-brand sm:w-8 sm:bg-white"
                    : "w-1.5 bg-brand/35 sm:w-2 sm:bg-white/55",
                )}
              />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
