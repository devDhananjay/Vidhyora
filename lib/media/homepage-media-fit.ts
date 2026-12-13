export const HERO_IMAGE_SIZE = {
  width: 1920,
  height: 1080,
  label: "1920 × 1080 px",
} as const;

export function requiresExactHeroImageSize(fit?: HomepageMediaFit | null) {
  return fit === "hero" || fit === "heroMobile";
}

export function heroImageSizeError(width: number, height: number) {
  return `Banner images must be exactly ${HERO_IMAGE_SIZE.label}. This image is ${width} × ${height} px.`;
}

/** Auto-crop dimensions for videos and for images outside the hero. */
export const HOMEPAGE_MEDIA_FITS = {
  hero: {
    width: 1920,
    height: 576,
    aspectLabel: "1920 × 576 px (10:3)",
  },
  heroMobile: {
    width: 1080,
    height: 1350,
    aspectLabel: "1080 × 1350 px (4:5)",
  },
  square: {
    width: 1200,
    height: 1200,
    aspectLabel: "1200 × 1200 px (1:1)",
    hint: "Required size: 1200 × 1200 px (square). Upload auto-crops to fit.",
  },
  wide: {
    width: 1600,
    height: 900,
    aspectLabel: "1600 × 900 px (16:9)",
    hint: "Required size: 1600 × 900 px (16:9). Upload auto-crops to fit.",
  },
} as const;

export type HomepageMediaFit = keyof typeof HOMEPAGE_MEDIA_FITS;
