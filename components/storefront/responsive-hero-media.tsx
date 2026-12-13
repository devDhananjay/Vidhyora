"use client";

import type { CSSProperties } from "react";
import { getImageProps } from "next/image";
import { isVideoUrl } from "@/lib/media/is-video-url";
import { WorldBannerVideo } from "@/components/storefront/world-banner-video";
import {
  HERO_MEDIA_CLASS,
  HERO_SIZES,
} from "@/lib/storefront/hero-banner-layout";
import { cn } from "@/lib/utils";

type ResponsiveHeroMediaProps = {
  src: string;
  srcMobile?: string | null;
  alt: string;
  poster?: string | null;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
  mobileViewport: boolean;
  autoPlay: boolean;
  quality?: number;
  play?: boolean;
  videoLoop?: boolean;
  onVideoEnded?: () => void;
};

/** Art-direction sources share a fixed frame. Mobile keeps artwork uncropped. */
export function ResponsiveHeroMedia({
  src,
  srcMobile,
  alt,
  poster,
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
  const mobile = srcMobile?.trim() || null;
  const desktopIsVideo = isVideoUrl(src);
  const mobileIsVideo = mobile ? isVideoUrl(mobile) : desktopIsVideo;
  const selected = mobileViewport && mobile ? mobile : src;
  const mediaClass = cn(HERO_MEDIA_CLASS, className);

  if (isVideoUrl(selected)) {
    return (
      <WorldBannerVideo
        key={selected}
        src={selected}
        poster={poster || undefined}
        active={play}
        autoPlay={autoPlay}
        loop={videoLoop}
        onEnded={onVideoEnded}
        priority={priority}
        className={mediaClass}
        style={style}
      />
    );
  }

  const fallbackImage = !desktopIsVideo && !mobileIsVideo ? src : selected;
  const shared = {
    alt,
    sizes: HERO_SIZES,
    quality,
  };

  const desktop = getImageProps({
    ...shared,
    src: fallbackImage,
    unoptimized: fallbackImage.startsWith("/uploads/"),
    width: 1920,
    height: 576,
    priority,
  });

  const { style: imageStyle, ...imageProps } = desktop.props;
  const phone = mobile && !desktopIsVideo && !mobileIsVideo
    ? getImageProps({
        ...shared,
        src: mobile,
        unoptimized: mobile.startsWith("/uploads/"),
        width: 1080,
        height: 1350,
      }).props
    : null;

  function imageLayer(decorative: boolean) {
    const layer = (
      // eslint-disable-next-line @next/next/no-img-element -- getImageProps provides responsive sources.
      <img
        {...imageProps}
        alt={decorative ? "" : alt}
        aria-hidden={decorative || undefined}
        className={decorative ? "absolute inset-0 size-full scale-110 object-cover opacity-55 blur-xl" : mediaClass}
        loading={decorative ? "lazy" : imageProps.loading}
        style={decorative ? imageStyle : { ...imageStyle, ...style }}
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
    </>
  );
}
