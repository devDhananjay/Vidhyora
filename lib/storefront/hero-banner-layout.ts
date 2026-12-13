/** The mobile carousel uses a common media frame. Campaign artwork fits inside it. */
export const HERO_FRAME_CLASS = [
  "relative w-full overflow-hidden bg-[#5c7a6a] max-md:mt-3",
  "md:aspect-[5/2] md:max-h-[min(42vw,420px)]",
  "lg:aspect-[10/3] lg:max-h-[min(34vw,480px)]",
  "xl:max-h-[min(30vw,560px)]",
  "2xl:max-h-[min(28vw,640px)]",
].join(" ");

export const HERO_MEDIA_STAGE_CLASS =
  "relative aspect-video w-full overflow-hidden bg-[#243b34] md:absolute md:inset-0 md:aspect-auto";

export const HERO_SIZES = "100vw";

export const HERO_MEDIA_CLASS =
  "absolute inset-0 z-10 block h-full w-full object-contain md:object-cover";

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
