/**
 * Homepage hero layout tokens — mobile and desktop are intentionally different.
 *
 * Mobile (<768 / max-md):
 *   Media keeps its intrinsic landscape ratio at 100vw width.
 *   Never force a taller frame + object-cover (that side-crops baked-in text/video).
 *   Overlay copy stacks under the media.
 *
 * Desktop (md+):
 *   Framed cinematic strip (5:2 → 10:3) with absolute cover fill — unchanged.
 *
 * Live failure (Dec 2026): CMS WhatsApp landscape video 832×464 was forced into
 * aspect 16/10 + min-height 320px + object-cover → right-side text cropped.
 */

/** Outer frame. Mobile height = content. Desktop = ratio + max-height caps. */
export const HERO_FRAME_CLASS = [
  "relative w-full overflow-hidden bg-[#5c7a6a] max-md:mt-3",
  "md:aspect-[5/2] md:max-h-[min(42vw,420px)]",
  "lg:aspect-[10/3] lg:max-h-[min(34vw,480px)]",
  "xl:max-h-[min(30vw,560px)]",
  "2xl:max-h-[min(28vw,640px)]",
].join(" ");

/**
 * Media stage.
 * Mobile: no forced aspect / min-height — child media is intrinsic width:100%.
 * Desktop: absolute fill inside the outer frame.
 */
export const HERO_MEDIA_STAGE_CLASS = [
  "relative w-full overflow-hidden bg-[#5c7a6a]",
  "md:absolute md:inset-0",
].join(" ");

/** mediaOnly mobile: no min-height (previous min-h caused cover cropping). */
export const HERO_MEDIA_ONLY_STAGE_EXTRA = "max-md:bg-[#281c19]";

export const HERO_SIZES = "100vw";

/**
 * Mobile media: block, full width, natural height (no crop).
 * Desktop: absolute cover fill.
 */
export const HERO_MEDIA_MOBILE_CLASS =
  "relative z-0 block h-auto w-full max-md:!static max-md:!inset-auto max-md:!h-auto max-md:!w-full max-md:max-h-[min(74svh,32rem)] max-md:object-contain md:absolute md:inset-0 md:h-full md:w-full md:object-cover";

export const HERO_DESKTOP_SCRIM_CLASS =
  "absolute inset-y-0 right-0 hidden bg-gradient-to-l from-black/55 via-black/28 to-transparent md:block";

export const HERO_CONTENT_CLASS = [
  "flex w-full flex-col items-center justify-center bg-[#faf4ec] px-4 pt-4",
  "pb-[max(1.25rem,env(safe-area-inset-bottom))]",
  "md:absolute md:inset-y-0 md:right-0 md:w-[50%] md:overflow-hidden md:bg-transparent md:px-6 md:py-0 md:pb-0",
  "lg:w-[48%] lg:px-8 xl:px-12",
].join(" ");

export const HERO_CTA_CLASS = [
  "mt-3 inline-flex shrink-0 items-center justify-center px-5 py-2.5",
  "text-xs tracking-[0.16em] uppercase transition",
  "max-md:min-h-11 max-md:rounded-full max-md:bg-brand max-md:font-semibold max-md:text-white",
  "md:mt-4 md:px-7 md:py-2.5 md:tracking-[0.22em]",
  "lg:mt-5",
].join(" ");
