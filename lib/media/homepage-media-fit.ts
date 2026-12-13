/**
 * Homepage CMS media canvas sizes — uploads are auto-cropped to these.
 * Hero desktop matches storefront `lg:aspect-[10/3]` with max-height caps.
 * Optional heroMobile art is 4:5 for phones when `imageMobile` is set.
 */
export const HOMEPAGE_MEDIA_FITS = {
  hero: {
    width: 1920,
    height: 576,
    /** 10:3 — same as hero slider on lg+ */
    aspectLabel: "1920 × 576 px (10:3)",
    hint:
      "Desktop hero: 1920 × 576 px (10:3). Image or video — upload auto-crops to this canvas. For phones, also upload Mobile media (4:5) when the subject needs different framing.",
  },
  heroMobile: {
    width: 1080,
    height: 1350,
    aspectLabel: "1080 × 1350 px (4:5)",
    hint:
      "Mobile hero art: 1080 × 1350 px (4:5). Keeps the main jewellery subject readable on phones. Optional — when empty, desktop media is reused with a mobile focal point.",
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
