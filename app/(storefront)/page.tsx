import { serializeJsonLd } from "@/lib/seo/json-ld";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Gem,
  Hammer,
  HeartHandshake,
  RefreshCcw,
  Shield,
  Sparkles,
} from "lucide-react";
import { ProductCard } from "@/components/products/product-card";
import {
  imageUrlsForProduct,
  jewelleryCardMeta,
  mapCardVariants,
  getProductBadgeSets,
  resolveProductBadge,
} from "@/lib/products/product-card-data";
import { getHomepageConfig } from "@/lib/content/get-homepage";
import {
  resolveHomepageSectionOrder,
  resolveHomepageVisibility,
  filterVisibleHeroSlides,
  isFestivalOfferActive,
  type HomepageSectionId,
} from "@/lib/validations/homepage";
import { StyleStories } from "@/components/storefront/style-stories";
import { ChooseYourLook } from "@/components/storefront/choose-your-look";
import { WeddingMoodboard } from "@/components/storefront/wedding-moodboard";
import { ExploreTraditions } from "@/components/storefront/explore-traditions";
import { HeroBannerSlider } from "@/components/storefront/hero-banner-slider";
import { isChristmasSeason } from "@/lib/season/festive";
import { MediaFill } from "@/components/storefront/media-fill";
import { RecentlyViewedRail } from "@/components/products/recently-viewed";
import { FestivalOfferModal } from "@/components/storefront/festival-offer-modal";
import {
  generateOrganizationStructuredData,
  generateWebSiteStructuredData,
} from "@/lib/structured-data";
import { getSiteSettings } from "@/lib/content/get-site-settings";
import type { ReactNode } from "react";
import type { CartPlpLine } from "@/actions/cart/get-cart";
import {
  APP_DESCRIPTION,
  APP_NAME,
  BRAND_OG_IMAGE_SRC,
  SEO_BRAND_NAME,
} from "@/lib/constants";
import { getSiteUrl } from "@/lib/site-url";
import {
  enrichHomepageWithProductMedia,
  getInStockHomepageCatalog,
  pickFeaturedFromCatalog,
} from "@/lib/products/homepage-products";
import { mergeFestivalHeroSlides } from "@/lib/content/festival-banners";
import { ensureActiveFestivalCoupons } from "@/lib/coupons/ensure-festival-coupons";

/** Rotate featured / tile product imagery about every 5 minutes. */
export const revalidate = 300;

export const metadata: Metadata = {
  // Absolute title for Google SERP — site UI still shows VIDYORA branding
  title: {
    absolute: SEO_BRAND_NAME,
  },
  description: APP_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: SEO_BRAND_NAME,
    siteName: SEO_BRAND_NAME,
    description: APP_DESCRIPTION,
    url: "/",
    images: [
      {
        url: BRAND_OG_IMAGE_SRC,
        width: 1200,
        height: 630,
        alt: APP_NAME,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SEO_BRAND_NAME,
    description: APP_DESCRIPTION,
    images: [BRAND_OG_IMAGE_SRC],
  },
};

const ASSURANCE_ICONS = [Hammer, HeartHandshake, Gem] as const;
const EXCHANGE_ICONS = [RefreshCcw, Shield, Sparkles, Award] as const;

async function getHomepageProductData() {
  // Avoid cart/session cookie reads here so the homepage stays crawl-friendly.
  const [catalog, badgeSets] = await Promise.all([
    getInStockHomepageCatalog(72),
    getProductBadgeSets(),
  ]);

  const featured = pickFeaturedFromCatalog(catalog, 8);

  return {
    catalog,
    cartLines: [] as CartPlpLine[],
    products: featured.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      brand: p.brand,
      basePrice: p.basePrice,
      compareAtPrice: p.compareAtPrice,
      thumbnail: p.thumbnail,
      images: imageUrlsForProduct(p),
      badge: resolveProductBadge(p, badgeSets),
      metalLabel: jewelleryCardMeta(p.attributes).label ?? null,
      variants: mapCardVariants(p.variants),
    })),
  };
}

function SectionHeading({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="mb-6 text-center md:mb-10">
      <h2 className="font-serif text-[clamp(1.75rem,7vw,2.25rem)] leading-tight text-balance text-brand md:text-5xl">{title}</h2>
      <span className="mx-auto mt-3 block h-px w-10 bg-[#b08d57]/65 md:mt-4 md:w-12 md:bg-brand/35" />
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-neutral-600 md:max-w-none md:text-base md:text-neutral-500">{subtitle}</p>
    </div>
  );
}

export default async function HomePage() {
  const [productData, homepageRaw, siteSettings] = await Promise.all([
    getHomepageProductData(),
    getHomepageConfig(),
    getSiteSettings(),
    // Keep festival coupons live during their redemption windows.
    ensureActiveFestivalCoupons().catch((error) => {
      console.error("ensureActiveFestivalCoupons", error);
      return null;
    }),
  ]);

  const homepage = enrichHomepageWithProductMedia(
    homepageRaw,
    productData.catalog,
  );
  const featuredProducts = {
    cartLines: productData.cartLines,
    products: productData.products,
  };

  const {
    collections,
    categories,
    trending,
    world,
    featured,
    assurance,
    exchange,
    hero,
    chooseYourLook,
    styleStories,
    exploreTraditions,
    weddingMoodboard,
  } = homepage;
  const visibility = resolveHomepageVisibility(homepage);
  const sectionOrder = resolveHomepageSectionOrder(homepage);
  const heroSlides = filterVisibleHeroSlides(
    mergeFestivalHeroSlides(hero.slides),
  );
  const siteUrl = getSiteUrl();
  const organizationLd = generateOrganizationStructuredData({
    name: SEO_BRAND_NAME,
    alternateName: APP_NAME,
    url: siteUrl,
    email: siteSettings.contact.supportEmail,
    phone: siteSettings.contact.supportPhone,
    logo: `${siteUrl}/brand/vidyora-logo.png`,
    sameAs: [
      siteSettings.social.instagram,
      siteSettings.social.facebook,
      siteSettings.social.youtube,
      siteSettings.social.twitter,
    ].filter(Boolean),
  });
  const websiteLd = generateWebSiteStructuredData({
    name: SEO_BRAND_NAME,
    alternateName: APP_NAME,
    url: siteUrl,
  });

  const sections: Record<HomepageSectionId, ReactNode> = {
    hero: <HeroBannerSlider slides={heroSlides} christmas={isChristmasSeason()} />,
    collections: (
      <section className="mx-auto max-w-6xl px-4 py-9 md:py-20">
        <SectionHeading
          title={collections.title}
          subtitle={collections.subtitle}
        />
        <div className="grid grid-cols-2 gap-3 md:grid-rows-2 md:gap-4">
          {collections.cards.map((card) => {
            const isTall = card.span === "tall";
            return (
              <Link
                key={card.id}
                href={card.href}
                className={
                  isTall
                    ? "group relative col-span-2 aspect-[5/4] overflow-hidden rounded-2xl md:col-span-1 md:row-span-2 md:aspect-auto md:min-h-[540px]"
                    : "group relative aspect-square overflow-hidden rounded-2xl md:aspect-auto md:min-h-[240px]"
                }
              >
                <MediaFill
                  src={card.image}
                  alt={card.title}
                  className="object-cover transition duration-700 group-hover:scale-105"
                  sizes={isTall ? "(max-width: 767px) 100vw, 50vw" : "50vw"}
                />
                <div
                  className={
                    isTall
                      ? "absolute inset-0 bg-gradient-to-t from-black/50 to-transparent"
                      : "absolute inset-0 bg-gradient-to-t from-black/40 to-transparent"
                  }
                />
                {isTall ? (
                  <div className="absolute inset-x-4 bottom-5 text-white sm:inset-x-8 sm:bottom-8">
                    <p className="font-serif text-3xl sm:text-4xl md:text-5xl">
                      {card.title}
                    </p>
                    {card.subtitle ? (
                      <p className="mt-2 text-sm text-white/80">
                        {card.subtitle}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="absolute inset-x-3 bottom-3 font-serif text-lg leading-tight text-white md:bottom-6 md:left-6 md:text-2xl">
                    {card.title}
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    ),
    categories: (
      <section className="mx-auto max-w-6xl px-4 py-8 md:py-12">
        <SectionHeading
          title={categories.title}
          subtitle={categories.subtitle}
        />
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-4 md:gap-5">
          {categories.items.map((category) => (
            <Link
              key={category.name}
              href={category.href}
              className="group text-center"
            >
              <div className="relative aspect-square overflow-hidden rounded-xl bg-[#dce8e6] md:rounded-2xl">
                <MediaFill
                  src={category.image}
                  alt={category.name}
                  className="object-cover transition duration-500 group-hover:scale-105"
                  sizes="(max-width: 768px) 50vw, 25vw"
                />
              </div>
              <p className="mt-2 text-sm font-medium text-neutral-700 md:mt-3 md:text-xs md:tracking-[0.18em] md:uppercase">
                {category.name}
              </p>
            </Link>
          ))}
          <Link
            href={categories.viewAll.href}
            className="flex aspect-square flex-col items-center justify-center self-start rounded-xl border border-border bg-[#faf4ec] p-3 text-center md:rounded-2xl md:border-neutral-200 md:bg-white md:p-6"
          >
            <p className="font-serif text-2xl text-brand">
              {categories.viewAll.countLabel}
            </p>
            <p className="mt-1 text-sm text-neutral-700">
              {categories.viewAll.caption}
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 text-xs tracking-wide text-brand md:mt-6 md:tracking-[0.2em] md:uppercase">
              View All
              <ArrowRight className="size-3.5 md:hidden" />
            </span>
          </Link>
        </div>
      </section>
    ),
    trending: (
      <section className="mx-auto max-w-6xl px-4 py-9 md:py-16">
        <SectionHeading title={trending.title} subtitle={trending.subtitle} />
        <div className="-mx-4 grid snap-x auto-cols-[76%] grid-flow-col gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid-flow-row md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:pb-0">
          {trending.items.map((item) => (
            <Link key={item.title} href={item.href} className="group snap-start">
              <div className="relative aspect-square overflow-hidden rounded-2xl">
                <MediaFill
                  src={item.image}
                  alt={item.title}
                  className="object-cover transition duration-700 group-hover:scale-105"
                  sizes="(max-width: 768px) 100vw, 33vw"
                />
              </div>
              <p className="mt-2.5 text-sm tracking-wide text-neutral-700 md:mt-4 md:text-center">
                {item.title}
              </p>
            </Link>
          ))}
        </div>
      </section>
    ),
    world: (
      <section className="mx-auto max-w-6xl px-4 py-8 md:py-12">
        <SectionHeading title={world.title} subtitle={world.subtitle} />
        <div className="grid gap-4 md:grid-cols-2">
          <Link
            href={world.wedding.href}
            className="group relative min-h-[280px] overflow-hidden rounded-2xl md:min-h-full"
          >
            <MediaFill
              src={world.wedding.image}
              alt={world.wedding.title}
              className="object-cover transition duration-700 group-hover:scale-[1.02]"
              sizes="(max-width: 768px) 100vw, 50vw"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent p-5 md:p-8">
              <p className="font-serif text-2xl text-white md:text-4xl">
                {world.wedding.title}
              </p>
              <p className="mt-1 text-sm text-white/80">
                {world.wedding.subtitle}
              </p>
            </div>
          </Link>
          <div className="grid gap-4">
            <div className="group relative aspect-video overflow-hidden rounded-2xl bg-[#29201c] md:aspect-auto md:min-h-[240px]">
              <MediaFill
                src={world.diamond.videoSrc}
                alt={world.diamond.title}
                className="object-contain md:object-cover"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
              <Link
                href={world.diamond.href}
                className="absolute inset-0 z-10"
                aria-label={`Shop ${world.diamond.title} jewellery`}
              >
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/35 via-black/10 to-transparent p-6">
                  <span className="font-serif text-2xl text-white drop-shadow-sm">
                    {world.diamond.title}
                  </span>
                </span>
              </Link>
            </div>
            <Link
              href={world.gold.href}
              className="group relative min-h-[240px] overflow-hidden rounded-2xl"
            >
              <MediaFill
                src={world.gold.image}
                alt={`${world.gold.title} jewellery`}
                className="object-cover transition duration-700 group-hover:scale-105"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/50 to-transparent p-6">
                <p className="font-serif text-2xl text-white">
                  {world.gold.title}
                </p>
              </div>
            </Link>
          </div>
        </div>
      </section>
    ),
    weddingMoodboard: (
      <WeddingMoodboard
        eyebrow={weddingMoodboard.eyebrow}
        title={weddingMoodboard.title}
        subtitle={weddingMoodboard.subtitle}
        ctaLabel={weddingMoodboard.ctaLabel}
        href={weddingMoodboard.href}
        polaroids={weddingMoodboard.polaroids}
        notes={weddingMoodboard.notes}
      />
    ),
    exploreTraditions: (
      <ExploreTraditions
        title={exploreTraditions.title}
        items={exploreTraditions.items}
      />
    ),
    featured: (
      <section className="mx-auto max-w-6xl px-4 py-9 md:py-16">
        <SectionHeading title={featured.title} subtitle={featured.subtitle} />
        {featuredProducts.products.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4 md:gap-x-4 md:gap-y-10">
            {featuredProducts.products.map((product) => (
              <ProductCard
                key={product.id}
                cartLines={featuredProducts.cartLines}
                product={product}
              />
            ))}
          </div>
        ) : null}
        <div className="mt-7 text-center md:mt-12">
          <Link
            href={featured.viewAllHref}
            className="inline-flex items-center rounded-full border border-[#2b1a16] px-8 py-3 text-xs tracking-[0.2em] uppercase transition hover:bg-[#2b1a16] hover:text-white"
          >
            View All
            <ArrowRight className="ml-2 size-4" />
          </Link>
        </div>
      </section>
    ),
    chooseYourLook: (
      <ChooseYourLook
        title={chooseYourLook.title}
        looks={chooseYourLook.looks}
      />
    ),
    styleStories: (
      <StyleStories
        eyebrow={styleStories.eyebrow}
        title={styleStories.title}
        subtitle={styleStories.subtitle}
        stories={styleStories.stories}
      />
    ),
    assurance: (
      <section className="border-y border-neutral-100 bg-[#faf8f6] py-9 md:py-16">
        <div className="mx-auto grid max-w-6xl items-center gap-6 px-4 text-center md:grid-cols-2 md:gap-12 md:text-left">
          <div>
            <h2 className="font-serif text-3xl text-balance text-neutral-900 md:text-5xl">
              {assurance.titlePrefix}{" "}
              <span className="text-brand">{assurance.titleAccent}</span>
            </h2>
            <p className="mt-3 text-sm text-neutral-600 md:mt-4 md:text-base md:text-neutral-500">{assurance.subtitle}</p>
          </div>
          <div className="grid grid-cols-1 gap-4 text-left sm:grid-cols-3 sm:gap-6 sm:text-center">
            {assurance.items.map((item, index) => {
              const Icon = ASSURANCE_ICONS[index] ?? Gem;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-3 sm:block"
                >
                  <Icon
                    className="size-8 shrink-0 text-[#b08d57] sm:mx-auto md:size-10"
                    strokeWidth={1.25}
                  />
                  <p className="text-[13px] leading-snug tracking-wide text-neutral-700 sm:mt-3 sm:text-xs">
                    {item.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    ),
    exchange: (
      <section className="py-9 md:py-14">
        <div className="mx-auto mb-6 max-w-3xl px-4 text-center md:mb-10">
          <h2 className="font-serif text-3xl text-brand md:text-4xl">{exchange.title}</h2>
          <p className="mt-2 text-sm text-neutral-500">{exchange.subtitle}</p>
        </div>
        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-8 px-4 md:grid-cols-4">
          {exchange.items.map((item, index) => {
            const Icon = EXCHANGE_ICONS[index] ?? Award;
            return (
              <div key={item.label} className="text-center">
                <div className="mx-auto flex size-16 items-center justify-center rounded-full border border-[#d4b484]">
                  <Icon
                    className="size-7 text-[#b08d57]"
                    strokeWidth={1.25}
                  />
                </div>
                <p className="mt-3 text-xs tracking-wide text-neutral-700">
                  {item.label}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    ),
  };

  return (
    <div className="bg-white text-[#2b1a16]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteLd) }}
      />

      {/* Primary page heading for SEO / a11y — visually hidden so hero stays brand-led */}
      <h1 className="sr-only">
        {SEO_BRAND_NAME} — stainless steel fashion jewellery for everyday wear
      </h1>

      {sectionOrder.map((id) =>
        visibility[id] ? <div key={id}>{sections[id]}</div> : null,
      )}

      <RecentlyViewedRail />

      {isFestivalOfferActive(homepage.festivalOffer) &&
      homepage.festivalOffer ? (
        <FestivalOfferModal offer={homepage.festivalOffer} />
      ) : null}
    </div>
  );
}
