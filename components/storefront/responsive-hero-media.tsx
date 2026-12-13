"use client";

import type { CSSProperties } from "react";
import { getImageProps } from "next/image";
import { isVideoUrl } from "@/lib/media/is-video-url";
import { WorldBannerVideo } from "@/components/storefront/world-banner-video";
import {
  HERO_MEDIA_MOBILE_CLASS,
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

/**
 * Mobile: intrinsic full-width media (no forced crop).
 * Desktop (md+): absolute object-cover fill of the framed hero.
 * Optional `srcMobile` / poster use CSS `<picture>` / `<source media>` so both
 * desktop+mobile files are not downloaded together.
 */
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
  const mediaClass = cn(HERO_MEDIA_MOBILE_CLASS, className);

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
        intrinsicMobile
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

  const {
    width: _w,
    height: _h,
    style: desktopStyle,
    ...desktopImg
  } = desktop.props;

  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- getImageProps art-direction
    <img
      {...desktopImg}
      alt={alt}
      className={mediaClass}
      style={{ ...desktopStyle, ...style }}
    />
  );

  if (!mobile || desktopIsVideo || mobileIsVideo) return img;

  const mobileProps = getImageProps({
    ...shared,
    src: mobile,
    unoptimized: mobile.startsWith("/uploads/"),
    width: 1080,
    height: 1350,
    priority,
  });

  return (
    <picture className="contents">
      <source
        media="(max-width: 767px)"
        srcSet={mobileProps.props.srcSet || mobileProps.props.src}
        sizes={mobileProps.props.sizes}
      />
      {img}
    </picture>
  );
}
