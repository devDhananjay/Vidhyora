"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { DEFAULT_HOMEPAGE_CONFIG } from "@/lib/content/homepage-defaults";
import type { HomepageHeroSlide } from "@/lib/validations/homepage";
import { BRAND_DISPLAY_NAME } from "@/lib/constants";
import { ResponsiveHeroMedia } from "@/components/storefront/responsive-hero-media";
import { isVideoUrl } from "@/lib/media/is-video-url";
import {
  HERO_CONTENT_CLASS,
  HERO_CTA_CLASS,
  HERO_DESKTOP_SCRIM_CLASS,
  HERO_FRAME_CLASS,
  HERO_MEDIA_ONLY_STAGE_EXTRA,
  HERO_MEDIA_STAGE_CLASS,
} from "@/lib/storefront/hero-banner-layout";
import { cn } from "@/lib/utils";

/** Image slides auto-advance after this many ms. */
const IMAGE_SLIDE_MS = 4000;
/** Safety net if a video never fires `ended` (approx 10s videos + buffer). */
const VIDEO_FALLBACK_MS = 12000;

function renderSlideTitle(slide: HomepageHeroSlide) {
  if (slide.titleMode === "script") {
    return (
      <span className="font-script text-[clamp(2.25rem,7vw,4.75rem)] leading-none text-brand md:text-white">
        {slide.titleLines.join(" ")}
      </span>
    );
  }

  if (slide.titleMode === "stacked") {
    const [first, ...rest] = slide.titleLines;
    return (
      <span className="text-brand md:text-white">
        <span className="block font-serif text-[clamp(1.45rem,4vw,2.6rem)] leading-tight tracking-[0.04em]">
          {first}
        </span>
        {rest.map((line) => (
          <span
            key={line}
            className="mt-1 block font-script text-[clamp(2.4rem,7vw,5rem)] leading-[0.9]"
          >
            {line}
          </span>
        ))}
      </span>
    );
  }

  return (
    <span className="font-serif text-[clamp(1.65rem,4.5vw,3.4rem)] leading-tight tracking-[0.02em] text-brand md:text-white">
      {slide.titleLines.join(" ")}
      <span className="ml-1 inline-block text-[0.55em] align-super text-[#946e41] md:text-white/90">
        ✦
      </span>
    </span>
  );
}

function mediaObjectProps(slide: HomepageHeroSlide) {
  // Mobile uses intrinsic sizing (no crop). Desktop cover focal is configurable.
  const desktopPos = slide.objectPosition?.trim() || "center";
  const mobilePos = slide.objectPositionMobile?.trim();

  return {
    className: "md:[object-position:var(--hero-pos-desktop)]",
    style: {
      ...(mobilePos ? { objectPosition: mobilePos } : null),
      "--hero-pos-desktop": desktopPos,
    } as CSSProperties,
  };
}

const mobileQuery = "(max-width: 767px)";
function subscribeToMobileViewport(callback: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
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
  const mobileViewport = useSyncExternalStore(
    subscribeToMobileViewport,
    () => window.matchMedia(mobileQuery).matches,
    () => false,
  );
  const activeMedia = mobileViewport && activeSlide?.imageMobile ? activeSlide.imageMobile : activeSlide?.image;
  const activeIsVideo = Boolean(activeMedia && isVideoUrl(activeMedia));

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
      className={HERO_FRAME_CLASS}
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
      <div className="relative w-full md:h-full">
        <div
          className="flex items-start motion-reduce:transition-none md:h-full md:items-stretch md:translate-x-[var(--hero-track)] md:transition-transform md:duration-700 md:ease-in-out"
          style={{ "--hero-track": `-${active * 100}%` } as CSSProperties}
        >
          {slides.map((slide, index) => {
            const isMediaOnly = slide.layout === "mediaOnly";
            const objectFit = mediaObjectProps(slide);

            return (
              <div
                key={slide.id}
                className={cn("relative flex w-full shrink-0 flex-col md:h-full md:bg-[#5c7a6a]", index !== active && "max-md:hidden")}
                aria-hidden={index !== active}
              >
                <div
                  className={cn(
                    HERO_MEDIA_STAGE_CLASS,
                    isMediaOnly && HERO_MEDIA_ONLY_STAGE_EXTRA,
                  )}
                >
                  <ResponsiveHeroMedia
                    src={slide.image}
                    srcMobile={slide.imageMobile}
                    poster={slide.poster}
                    alt={slide.alt}
                    priority={index === 0}
                    quality={index === 0 ? 90 : 85}
                    className={objectFit.className}
                    style={objectFit.style}
                    mobileViewport={mobileViewport}
                    autoPlay={!reduceMotion}
                    play={index === active}
                    videoLoop={slideCount === 1}
                    onVideoEnded={
                      index === active && !reduceMotion
                        ? goNext
                        : undefined
                    }
                  />
                </div>

                {!isMediaOnly ? (
                  <>
                    {slide.contentAlign === "right" ? (
                      <div
                        className={cn(
                          "absolute inset-y-0 right-0 hidden md:block",
                          slide.panelClassName,
                        )}
                        style={{ backgroundColor: slide.panelColor }}
                      />
                    ) : (
                      <div
                        className={cn(
                          HERO_DESKTOP_SCRIM_CLASS,
                          slide.panelClassName,
                        )}
                      />
                    )}

                    <div
                      className={cn(
                        HERO_CONTENT_CLASS,
                        slideCount > 1 ? "max-md:pb-10" : null,
                      )}
                    >
                      <div className="flex max-w-md flex-col items-center text-center">
                        <Image
                          src="/brand/vidyora-monogram-clear.png"
                          alt={BRAND_DISPLAY_NAME}
                          width={120}
                          height={120}
                          className="hidden object-contain drop-shadow-md md:block md:h-14 md:w-14 lg:h-20 lg:w-20 xl:h-24 xl:w-24"
                          unoptimized
                        />
                        <p className="mt-1 hidden font-serif tracking-[0.14em] text-white md:block md:text-sm lg:text-base xl:text-lg">
                          {BRAND_DISPLAY_NAME}
                        </p>
                        {slide.eyebrow ? (
                          <p className="text-[10px] font-medium tracking-[0.24em] text-[#805939] uppercase md:mt-1.5 md:tracking-[0.35em] md:text-white/85">
                            {slide.eyebrow}
                          </p>
                        ) : null}
                        <div className="mt-1.5 md:mt-2 lg:mt-3">
                          {renderSlideTitle(slide)}
                        </div>
                        <p
                          className={cn(
                            "mt-1 max-w-xs text-sm leading-snug text-[#6b5246] md:mt-2 md:text-[15px] md:text-white/90",
                            slide.id === "joy-of-dressing" && "italic",
                          )}
                        >
                          {slide.subtitle}
                        </p>
                        <Link
                          href={slide.ctaHref}
                          tabIndex={index === active ? undefined : -1}
                          className={cn(slide.ctaClassName, HERO_CTA_CLASS)}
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
          <div className="flex justify-center bg-[#faf4ec] md:absolute md:bottom-3 md:left-1/2 md:z-20 md:-translate-x-1/2 md:rounded-full md:bg-black/35">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Go to slide ${index + 1}`}
                aria-current={index === active ? "true" : undefined}
                onClick={() => setActive(index)}
                className="flex min-h-10 min-w-8 items-center justify-center px-1 md:min-h-7"
              >
                <span className={cn(
                  "h-1.5 rounded-full transition-all",
                  index === active ? "w-6 bg-brand md:bg-white" : "w-1.5 bg-brand/40 md:bg-white/55",
                )} />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
