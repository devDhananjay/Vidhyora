"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { getImageProps } from "next/image";
import { isVideoUrl } from "@/lib/media/is-video-url";
import { WorldBannerVideo } from "@/components/storefront/world-banner-video";
import { HERO_MEDIA_CLASS, HERO_SIZES } from "@/lib/storefront/hero-banner-layout";
import { cn } from "@/lib/utils";

type ResponsiveHeroMediaProps = {
  src: string;
  srcMobile?: string | null;
  alt: string;
  poster?: string | null;
  posterMobile?: string | null;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
  mobileViewport: boolean | null;
  autoPlay: boolean;
  quality?: number;
  play?: boolean;
  videoLoop?: boolean;
  onVideoEnded?: () => void;
};

type NavigatorConnection = Navigator & { connection?: EventTarget & { saveData?: boolean } };

function subscribeToDataSaver(callback: () => void) {
  const connection = (navigator as NavigatorConnection).connection;
  connection?.addEventListener("change", callback);
  return () => connection?.removeEventListener("change", callback);
}

const EMPTY_IMAGE = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";

/** Let picture select a device-specific still before any video starts. */
export function ResponsiveHeroMedia({
  src,
  srcMobile,
  alt,
  poster,
  posterMobile,
  className,
  style,
  priority = false,
  mobileViewport,
  autoPlay,
  quality = 90,
  play = true,
  videoLoop = true,
  onVideoEnded,
}: ResponsiveHeroMediaProps) {
  const saveData = useSyncExternalStore(
    subscribeToDataSaver,
    () => Boolean((navigator as NavigatorConnection).connection?.saveData),
    () => true,
  );
  const mobile = srcMobile?.trim() || src;
  const desktopVideo = isVideoUrl(src);
  const mobileVideo = isVideoUrl(mobile);
  const desktopStill = desktopVideo ? poster || (mobileVideo ? null : mobile) : src;
  const mobileStill = mobileVideo ? posterMobile || poster || (!desktopVideo ? src : null) : mobile;
  const selected = mobileViewport ? mobile : src;
  const selectedStill = mobileViewport ? mobileStill : desktopStill;
  const mediaClass = cn(HERO_MEDIA_CLASS, className);

  function getStillProps(path: string | null, phone = false) {
    const image = path && !isVideoUrl(path) ? path : EMPTY_IMAGE;
    return getImageProps({
      src: image,
      alt, quality, sizes: HERO_SIZES,
      width: phone ? 1080 : 1920,
      height: phone ? 1350 : 576,
      unoptimized: image.startsWith("/uploads/") || image === EMPTY_IMAGE,
      priority,
    }).props;
  }

  const desktop = getStillProps(desktopStill);
  const phone = mobileStill !== desktopStill ? getStillProps(mobileStill, true) : null;

  function imageLayer(decorative: boolean) {
    const layer = (
      // eslint-disable-next-line @next/next/no-img-element -- picture provides art direction.
      <img
        {...desktop}
        alt={decorative ? "" : alt}
        aria-hidden={decorative || undefined}
        className={decorative ? "absolute inset-0 size-full scale-110 object-cover opacity-55 blur-xl" : mediaClass}
        loading={decorative ? "lazy" : desktop.loading}
        style={decorative ? desktop.style : { ...desktop.style, ...style }}
      />
    );
    return phone ? (
      <picture className="contents">
        <source media="(max-width: 767px)" srcSet={phone.srcSet || phone.src} sizes={phone.sizes} />
        {layer}
      </picture>
    ) : layer;
  }

  return (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden md:hidden">
        {imageLayer(true)}
      </span>
      {imageLayer(false)}
      {mobileViewport !== null && isVideoUrl(selected) ? (
        <WorldBannerVideo
          key={selected}
          src={selected}
          showFallbackUntilPlaying={Boolean(selectedStill)}
          active={play}
          autoPlay={autoPlay && !saveData}
          loop={videoLoop}
          onEnded={onVideoEnded}
          priority={priority}
          className={mediaClass}
          style={style}
        />
      ) : null}
    </>
  );
}
