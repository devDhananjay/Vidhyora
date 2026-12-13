import { z } from "zod";

export const homepageCollectionCardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  image: z.string().min(1),
  href: z.string().min(1),
  span: z.enum(["tall", "normal"]).optional(),
});

export const homepageCategoryItemSchema = z.object({
  name: z.string().min(1),
  href: z.string().min(1),
  image: z.string().min(1),
});

export const homepageTrendingItemSchema = z.object({
  title: z.string().min(1),
  href: z.string().min(1),
  image: z.string().min(1),
});

export const homepageHeroSlideSchema = z.object({
  id: z.string().min(1),
  /** Primary / desktop media (image or video). */
  image: z.string().min(1),
  /**
   * Optional mobile art-direction asset (image or video).
   * Prefer 1080×1350 (4:5) stills or a mobile-framed video.
   * When omitted, desktop media is used with mobile object-position.
   */
  imageMobile: z.string().optional().nullable(),
  /** Poster / fallback still for hero videos (LCP + autoplay failure). */
  poster: z.string().optional().nullable(),
  posterMobile: z.string().optional().nullable(),
  alt: z.string().min(1),
  /**
   * overlay = classic text + CTA panel.
   * mediaOnly = full-bleed image/video with no copy or buttons.
   */
  layout: z.enum(["overlay", "mediaOnly"]).optional().default("overlay"),
  /** CSS object-position for md+ (e.g. "center", "left center", "50% 30%"). */
  objectPosition: z.string().optional().nullable(),
  /** CSS object-position below md. */
  objectPositionMobile: z.string().optional().nullable(),
  panelColor: z.string().min(1),
  panelClassName: z.string().min(1),
  contentAlign: z.enum(["right", "right-soft"]),
  eyebrow: z.string().optional(),
  titleMode: z.enum(["script", "stacked", "serif"]),
  // Allow empty while editing; fill a placeholder so save never crashes.
  titleLines: z
    .array(z.string())
    .transform((lines) => {
      const cleaned = lines.map((l) => l.trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned : ["Banner"];
    }),
  subtitle: z
    .string()
    .transform((s) => (s.trim().length > 0 ? s : " ")),
  cta: z
    .string()
    .transform((s) => (s.trim().length > 0 ? s : "SHOP NOW")),
  ctaHref: z
    .string()
    .transform((s) => (s.trim().length > 0 ? s : "/products")),
  ctaClassName: z.string().min(1),
  /** When false, slide is hidden on the storefront. Default true. */
  isActive: z.boolean().optional(),
  /** ISO datetime — empty/null = no start bound. */
  visibleFrom: z.string().optional().nullable(),
  /** ISO datetime — empty/null = no end bound. */
  visibleUntil: z.string().optional().nullable(),
});

export const homepageLookSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  image: z.string().min(1),
  href: z.string().min(1),
});

export const homepageStyleStorySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  /** Main media — image or video (autoplays when video). */
  media: z.string().min(1),
  /** Cover / poster image shown behind video or when inactive. */
  poster: z.string().min(1),
  href: z.string().min(1),
});

export const homepageTraditionMomentSchema = z.object({
  label: z.string().min(1),
  image: z.string().min(1),
});

export const homepageTraditionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  image: z.string().min(1),
  href: z.string().min(1),
  moments: z.array(homepageTraditionMomentSchema).min(1),
});

export const homepageMoodboardPolaroidSchema = z.object({
  caption: z.string().min(1),
  image: z.string().min(1),
  rotate: z.number(),
  top: z.string().min(1),
  left: z.string().min(1),
  w: z.number(),
  z: z.number(),
});

export const homepageMoodboardNoteSchema = z.object({
  label: z.string().optional(),
  text: z.string().min(1),
  rotate: z.number(),
  top: z.string().min(1),
  left: z.string().min(1),
  w: z.number(),
  z: z.number(),
});

export const homepageFestivalOfferBudgetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  href: z.string().min(1),
});

export const homepageFestivalOfferImageSchema = z.object({
  src: z.string().min(1),
  alt: z.string().min(1),
  /** Degrees — small tilt like Tanishq polaroids. */
  rotate: z.number().optional(),
});

export const homepageFestivalOfferSchema = z.object({
  /** Stable id for dismiss / once-per-campaign localStorage. */
  id: z.string().min(1),
  enabled: z.boolean(),
  visibleFrom: z.string().optional().nullable(),
  visibleUntil: z.string().optional().nullable(),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  /** Highlighted pill text inside the subtitle, e.g. "festive offer". */
  highlight: z.string().min(1),
  /** after dismiss: once = never again for this id; session = until tab close; daily = once per day */
  frequency: z.enum(["once", "session", "daily"]),
  images: z.array(homepageFestivalOfferImageSchema).min(2).max(4),
  budgets: z.array(homepageFestivalOfferBudgetSchema).min(1).max(8),
});

export const HOMEPAGE_SECTION_IDS = [
  "hero",
  "collections",
  "categories",
  "trending",
  "world",
  "weddingMoodboard",
  "exploreTraditions",
  "featured",
  "chooseYourLook",
  "styleStories",
  "assurance",
  "exchange",
] as const;

export type HomepageSectionId = (typeof HOMEPAGE_SECTION_IDS)[number];

export const DEFAULT_HOMEPAGE_VISIBILITY: Record<HomepageSectionId, boolean> = {
  hero: true,
  collections: true,
  categories: true,
  trending: true,
  world: true,
  weddingMoodboard: true,
  exploreTraditions: true,
  featured: true,
  chooseYourLook: true,
  styleStories: true,
  assurance: true,
  exchange: true,
};

export const homepageSectionVisibilitySchema = z
  .object({
    hero: z.boolean().default(true),
    collections: z.boolean().default(true),
    categories: z.boolean().default(true),
    trending: z.boolean().default(true),
    world: z.boolean().default(true),
    weddingMoodboard: z.boolean().default(true),
    exploreTraditions: z.boolean().default(true),
    featured: z.boolean().default(true),
    chooseYourLook: z.boolean().default(true),
    styleStories: z.boolean().default(true),
    assurance: z.boolean().default(true),
    exchange: z.boolean().default(true),
  })
  .default(DEFAULT_HOMEPAGE_VISIBILITY);

export const homepageSectionScheduleEntrySchema = z.object({
  /** ISO date string (date or datetime). Empty/null = no start bound. */
  visibleFrom: z.string().optional().nullable(),
  /** ISO date string (date or datetime). Empty/null = no end bound. */
  visibleUntil: z.string().optional().nullable(),
});

export const homepageSectionScheduleSchema = z
  .object({
    hero: homepageSectionScheduleEntrySchema.optional(),
    collections: homepageSectionScheduleEntrySchema.optional(),
    categories: homepageSectionScheduleEntrySchema.optional(),
    trending: homepageSectionScheduleEntrySchema.optional(),
    world: homepageSectionScheduleEntrySchema.optional(),
    weddingMoodboard: homepageSectionScheduleEntrySchema.optional(),
    exploreTraditions: homepageSectionScheduleEntrySchema.optional(),
    featured: homepageSectionScheduleEntrySchema.optional(),
    chooseYourLook: homepageSectionScheduleEntrySchema.optional(),
    styleStories: homepageSectionScheduleEntrySchema.optional(),
    assurance: homepageSectionScheduleEntrySchema.optional(),
    exchange: homepageSectionScheduleEntrySchema.optional(),
  })
  .optional();

export const DEFAULT_HOMEPAGE_SECTION_ORDER: HomepageSectionId[] = [
  ...HOMEPAGE_SECTION_IDS,
];

export const homepageConfigSchema = z.object({
  version: z.literal(1),
  visibility: homepageSectionVisibilitySchema.optional(),
  /** Display order of homepage sections (ids). Missing ids append in default order. */
  sectionOrder: z.array(z.enum(HOMEPAGE_SECTION_IDS)).optional(),
  /** Optional date windows when a section should appear. */
  sectionSchedule: homepageSectionScheduleSchema,
  collections: z.object({
    title: z.string().min(1),
    subtitle: z.string().min(1),
    cards: z.array(homepageCollectionCardSchema).min(1),
  }),
  categories: z.object({
    title: z.string().min(1),
    subtitle: z.string().min(1),
    items: z.array(homepageCategoryItemSchema).min(1),
    viewAll: z.object({
      countLabel: z.string().min(1),
      caption: z.string().min(1),
      href: z.string().min(1),
    }),
  }),
  trending: z.object({
    title: z.string().min(1),
    subtitle: z.string().min(1),
    items: z.array(homepageTrendingItemSchema).min(1),
  }),
  world: z.object({
    title: z.string().min(1),
    subtitle: z.string().min(1),
    wedding: z.object({
      title: z.string().min(1),
      subtitle: z.string().min(1),
      image: z.string().min(1),
      href: z.string().min(1),
    }),
    diamond: z.object({
      title: z.string().min(1),
      videoSrc: z.string().min(1),
      href: z.string().min(1),
    }),
    gold: z.object({
      title: z.string().min(1),
      image: z.string().min(1),
      href: z.string().min(1),
    }),
  }),
  featured: z.object({
    title: z.string().min(1),
    subtitle: z.string().min(1),
    viewAllHref: z.string().min(1),
  }),
  assurance: z.object({
    titlePrefix: z.string().min(1),
    titleAccent: z.string().min(1),
    subtitle: z.string().min(1),
    items: z.array(z.object({ label: z.string().min(1) })).length(3),
  }),
  exchange: z.object({
    title: z.string().min(1),
    subtitle: z.string().min(1),
    items: z.array(z.object({ label: z.string().min(1) })).length(4),
  }),
  hero: z.object({
    slides: z.array(homepageHeroSlideSchema).min(1),
  }),
  chooseYourLook: z.object({
    title: z.string().min(1),
    looks: z.array(homepageLookSchema).min(1),
  }),
  styleStories: z.object({
    eyebrow: z.string().min(1),
    title: z.string().min(1),
    subtitle: z.string().min(1),
    stories: z.array(homepageStyleStorySchema).min(1),
  }),
  exploreTraditions: z.object({
    title: z.string().min(1),
    items: z.array(homepageTraditionSchema).min(1),
  }),
  weddingMoodboard: z.object({
    eyebrow: z.string().min(1),
    title: z.string().min(1),
    subtitle: z.string().min(1),
    ctaLabel: z.string().min(1),
    href: z.string().min(1),
    polaroids: z.array(homepageMoodboardPolaroidSchema).min(1),
    notes: z.array(homepageMoodboardNoteSchema).min(1),
  }),
  /**
   * Optional Tanishq-style festival / budget offer popup.
   * Schedule with enabled + visibleFrom/visibleUntil — set dates in advance.
   */
  festivalOffer: homepageFestivalOfferSchema.optional(),
});

export type HomepageConfigData = z.infer<typeof homepageConfigSchema>;
export type HomepageHeroSlide = z.infer<typeof homepageHeroSlideSchema>;
export type HomepageLook = z.infer<typeof homepageLookSchema>;
export type HomepageStyleStory = z.infer<typeof homepageStyleStorySchema>;
export type HomepageTradition = z.infer<typeof homepageTraditionSchema>;
export type HomepageMoodboardPolaroid = z.infer<
  typeof homepageMoodboardPolaroidSchema
>;
export type HomepageMoodboardNote = z.infer<typeof homepageMoodboardNoteSchema>;
export type HomepageFestivalOffer = z.infer<typeof homepageFestivalOfferSchema>;

function parseScheduleBound(value?: string | null): Date | null {
  if (!value || !String(value).trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isWithinSchedule(
  schedule:
    | { visibleFrom?: string | null; visibleUntil?: string | null }
    | undefined,
  now: Date,
): boolean {
  if (!schedule) return true;
  const fromRaw = schedule.visibleFrom?.trim();
  const untilRaw = schedule.visibleUntil?.trim();
  const from = parseScheduleBound(fromRaw);
  const until = parseScheduleBound(untilRaw);
  // Invalid non-empty dates fail closed (don't show forever).
  if (fromRaw && !from) return false;
  if (untilRaw && !until) return false;
  if (from && now < from) return false;
  if (until && now > until) return false;
  return true;
}

/** True when the festival budget popup should render on the storefront. */
export function isFestivalOfferActive(
  offer: HomepageFestivalOffer | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!offer?.enabled) return false;
  return isWithinSchedule(
    { visibleFrom: offer.visibleFrom, visibleUntil: offer.visibleUntil },
    now,
  );
}

export function resolveHomepageVisibility(
  config: HomepageConfigData,
  now: Date = new Date(),
): Record<HomepageSectionId, boolean> {
  const base = {
    ...DEFAULT_HOMEPAGE_VISIBILITY,
    ...(config.visibility ?? {}),
  };
  const schedule = config.sectionSchedule ?? {};
  const result = { ...base };
  for (const id of HOMEPAGE_SECTION_IDS) {
    if (!result[id]) continue;
    if (!isWithinSchedule(schedule[id], now)) {
      result[id] = false;
    }
  }
  return result;
}

/** Ordered section ids for rendering (all ids, including hidden — filter with visibility). */
export function resolveHomepageSectionOrder(
  config: HomepageConfigData,
): HomepageSectionId[] {
  const preferred = config.sectionOrder ?? [];
  const seen = new Set<HomepageSectionId>();
  const ordered: HomepageSectionId[] = [];
  for (const id of preferred) {
    if (HOMEPAGE_SECTION_IDS.includes(id) && !seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  for (const id of DEFAULT_HOMEPAGE_SECTION_ORDER) {
    if (!seen.has(id)) ordered.push(id);
  }
  return ordered;
}

/** Hero slides that should render now (active + within schedule window). */
export function filterVisibleHeroSlides(
  slides: HomepageHeroSlide[],
  now: Date = new Date(),
): HomepageHeroSlide[] {
  return slides.filter(
    (slide) =>
      slide.isActive !== false &&
      isWithinSchedule(
        {
          visibleFrom: slide.visibleFrom,
          visibleUntil: slide.visibleUntil,
        },
        now,
      ),
  );
}
