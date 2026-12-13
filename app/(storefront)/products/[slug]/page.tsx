import { merchantVariantUrl } from "@/lib/merchant/variant-url";
import { cache } from "react";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { getCommerceSettings } from "@/lib/content/commerce-settings";
import { getSiteSettings } from "@/lib/content/get-site-settings";
import { Breadcrumbs } from "@/components/products/breadcrumbs";
import { ProductBackNav } from "@/components/products/product-back-nav";
import { SellerInfo } from "@/components/products/seller-info";
import { ProductPolicy } from "@/components/products/product-policy";
import { RelatedProducts } from "@/components/products/related-products";
import { JewelleryDetails } from "@/components/products/jewellery-details";
import { ProductTrustPanel } from "@/components/products/product-trust-panel";
import { DeliveryPincodeChecker } from "@/components/products/delivery-pincode-checker";
import { ProductGallery } from "@/components/products/product-gallery";
import { ProductTrustStrip } from "@/components/products/product-trust-strip";
import { ProductPurchasePanel } from "@/components/products/product-purchase-panel";
import { HowItSitsAid } from "@/components/products/how-it-sits-aid";
import {
  RecentlyViewedRail,
  RecentlyViewedTracker,
} from "@/components/products/recently-viewed";
import { ReviewStatsCard } from "@/components/reviews/review-stats-card";
import { ReviewsList } from "@/components/reviews/reviews-list";
import { ProductQA } from "@/components/products/product-qa";
import { CustomJewelleryBuilder } from "@/components/products/custom-jewellery-builder";
import { getProductCustomizationSpec } from "@/actions/products/customization";
import { Sparkles } from "lucide-react";
import {
  generateProductStructuredData,
  generateBreadcrumbStructuredData,
} from "@/lib/structured-data";
import { buildProductSeoMeta } from "@/lib/seo/product-meta";
import { getSiteUrl } from "@/lib/site-url";
import { auth } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/roles";
import { getProductReviews } from "@/actions/reviews/get-reviews";
import { getProductQuestions } from "@/actions/products/product-questions";
import { getWishlistProductIds } from "@/actions/wishlist/manage-wishlist";
import {
  getProductBadgeSets,
  jewelleryCardMeta,
  productBadgeLabel,
  resolveProductBadge,
  imageUrlsForProduct,
} from "@/lib/products/product-card-data";

const getProduct = cache(async (slug: string) => {
  const product = await prisma.product.findUnique({
    where: { slug },
    include: {
      category: true,
      seller: {
        include: {
          seller: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      },
      variants: {
        where: { isActive: true },
        orderBy: { price: "asc" },
      },
      images: {
        orderBy: { sortOrder: "asc" },
      },
      policy: true,
    },
  });

  if (
    !product ||
    product.status !== "ACTIVE" ||
    product.approvalStatus !== "APPROVED" ||
    product.seller.verificationStatus !== "APPROVED"
  ) {
    return null;
  }

  return product;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) {
    notFound();
  }

  const seo = buildProductSeoMeta({
    name: product.name,
    shortDescription: product.shortDescription,
    description: product.description,
    categoryName: product.category?.name,
    metaTitle: product.metaTitle,
    metaDescription: product.metaDescription,
  });
  return publicPageMetadata({
    ...seo,
    path: `/products/${encodeURIComponent(slug)}`,
    image: imageUrlsForProduct(product)[0],
  });
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; variant?: string | string[] }>;
}) {
  const { slug } = await params;
  const { from, variant } = await searchParams;
  const product = await getProduct(slug);

  if (!product) {
    notFound();
  }

  const requestedVariant = typeof variant === "string"
    ? product.variants.find(({ sku }) => sku === variant) : undefined;
  const defaultVariant = requestedVariant ?? product.variants[0];
  const basePrice = Number(requestedVariant?.price ?? product.basePrice);
  const listPrice = Number(requestedVariant
    ? requestedVariant.compareAtPrice ?? (product.variants.length === 1 ? product.compareAtPrice : null) ?? 0
    : product.compareAtPrice ?? 0);
  const compareAtPrice = listPrice > basePrice ? listPrice : null;
  const discount = compareAtPrice
    ? Math.round(((compareAtPrice - basePrice) / compareAtPrice) * 100)
    : 0;

  const inStock = (requestedVariant ? [requestedVariant] : product.variants).some(
    (v) => v.stock - v.reservedStock > 0,
  );
  const jewelleryKind = (() => {
    const hay = `${product.name} ${product.category.name}`.toLowerCase();
    if (/bangle|bracelet|kada/.test(hay)) return "bangle" as const;
    if (/earring|jhumka|stud|hoop/.test(hay)) return "earring" as const;
    if (/\bring\b|\brings\b|\bband\b/.test(hay)) return "ring" as const;
    if (/necklace|chain|pendant|haar/.test(hay)) return "necklace" as const;
    if (/nose|nath/.test(hay)) return "nose" as const;
    return "jewellery" as const;
  })();
  const onModelImages = product.images
    .filter(
      (image) =>
        image.role === "ON_MODEL" &&
        image.kind?.toUpperCase() !== "VIDEO",
    )
    .map((image) => ({
      id: image.id,
      url: image.url,
      altText: image.altText,
    }));
  const tryOnImageUrl =
    product.images.find(
      (image) =>
        image.kind?.toUpperCase() !== "VIDEO" &&
        (image.role === "PRODUCT" || !image.role),
    )?.url ||
    product.thumbnail ||
    product.images[0]?.url ||
    null;
  const [wishlistIds, reviews, questions, customSpec, session, commerce, siteSettings, badgeSets] =
    await Promise.all([
      getWishlistProductIds(),
      getProductReviews(product.id),
      getProductQuestions(product.id),
      getProductCustomizationSpec(product.id),
      auth(),
      getCommerceSettings(),
      getSiteSettings(),
      getProductBadgeSets(),
    ]);
  const isSignedIn = Boolean(session?.user?.id);
  const canManageProductFeedback = Boolean(
    session?.user?.id &&
      (session.user.id === product.sellerId ||
        isPlatformAdmin(session.user.role)),
  );
  const isInWishlist = wishlistIds.includes(product.id);
  const whatsappNumber = siteSettings.contact.whatsappNumber || undefined;
  const cardBadge = resolveProductBadge(product, badgeSets);

  const isCertified = Boolean(
    product.certificateNumber?.trim() || product.certificateUrl?.trim(),
  );
  const materialPillLabel =
    jewelleryCardMeta(product.attributes).label || product.category.name;

  const siteUrl = getSiteUrl();
  const variantImages = requestedVariant
    ? product.images.filter((image) => image.variantId === requestedVariant.id)
    : [];
  const mediaForDisplay = variantImages.length
    ? [...variantImages, ...product.images.filter((image) => !image.variantId)]
    : product.images;
  const variantThumbnail = imageUrlsForProduct({ images: variantImages })[0] || product.thumbnail;
  const productStructuredData = generateProductStructuredData(
    requestedVariant ? { ...product, variants: [requestedVariant] } : product,
    {
    images: imageUrlsForProduct({ thumbnail: variantThumbnail, images: mediaForDisplay }),
    offerPath: requestedVariant ? merchantVariantUrl(product.slug, requestedVariant.sku) : undefined,
    aggregateRating: {
      averageRating: reviews.stats.averageRating,
      totalReviews: reviews.stats.totalReviews,
    },
    reviews: reviews.reviews.map((review) => ({
      rating: review.rating,
      title: review.title,
      comment: review.comment,
      authorName: review.user?.name,
      datePublished: review.createdAt,
    })),
  });
  const breadcrumbStructuredData = generateBreadcrumbStructuredData([
    { name: "Home", url: siteUrl },
    {
      name: product.category.name,
      url: `${siteUrl}/categories/${product.category.slug}`,
    },
    {
      name: product.name,
      url: `${siteUrl}/products/${product.slug}`,
    },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(productStructuredData),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbStructuredData),
        }}
      />

      <div className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 md:py-8">
          <ProductBackNav
            from={from}
            categoryHref={`/categories/${product.category.slug}`}
            categoryLabel={product.category.name}
          />
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              {
                label: product.category.name,
                href: `/categories/${product.category.slug}`,
              },
              { label: product.name, href: "#" },
            ]}
          />

          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 md:mt-6 md:gap-8 lg:grid-cols-2 lg:gap-12">
            <ProductGallery
              name={product.name}
              thumbnail={variantThumbnail}
              images={mediaForDisplay}
              videoUrl={product.videoUrl}
              discount={discount}
              isCertified={isCertified}
              jewelleryKind={jewelleryKind}
            />

            <div className="space-y-5 md:space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs tracking-[0.22em] text-[#8b2e2e] uppercase">
                    {product.brand}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f6ebe8] px-2 py-0.5 text-[10px] font-medium tracking-[0.08em] text-[#8b2e2e] uppercase">
                    <Sparkles className="size-2.5" strokeWidth={2} />
                    {materialPillLabel}
                  </span>
                </div>
                <h1 className="mt-2 font-serif text-[clamp(1.65rem,6vw,2rem)] leading-tight text-balance text-neutral-900 md:text-[2.5rem]">
                  {product.name}
                </h1>
                {cardBadge ? (
                  <span className="mt-3 inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-[#8b2e2e] via-[#a34444] to-[#c5a46e] px-2.5 py-1 text-[10px] font-semibold tracking-[0.06em] text-white uppercase shadow-sm">
                    <Sparkles className="size-2.5" strokeWidth={2.2} />
                    {productBadgeLabel(cardBadge)}
                  </span>
                ) : null}
                {product.shortDescription ? (
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-neutral-500 md:text-[15px]">
                    {product.shortDescription}
                  </p>
                ) : null}
              </div>

              <div className="rounded-2xl border border-border bg-[#fffaf6] px-4 py-4 md:border-neutral-200 md:bg-white md:px-5">
                <div className="flex flex-wrap items-end gap-3">
                  <span className="font-serif text-3xl text-brand md:text-4xl">
                    {formatCurrency(basePrice)}
                  </span>
                  {compareAtPrice ? (
                    <>
                      <span className="pb-1 text-lg text-neutral-400 line-through">
                        {formatCurrency(compareAtPrice)}
                      </span>
                      <span className="mb-1 rounded-full bg-[#8b2e2e] px-2.5 py-0.5 text-xs font-semibold text-white">
                        {discount}% OFF
                      </span>
                    </>
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-neutral-500">
                  Inclusive of all taxes · No hidden making charges at checkout
                </p>
                <div className="mt-3">
                  {inStock ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f5ef] px-3 py-1 text-xs font-medium text-[#2f6b4f]">
                      <span className="size-1.5 rounded-full bg-[#2f6b4f]" />
                      In Stock — ready to ship
                    </span>
                  ) : (
                    <span className="inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
                      Out of Stock
                    </span>
                  )}
                </div>
              </div>

              <ProductTrustStrip
                returnWindowDays={
                  product.policy?.returnWindowDays ||
                  commerce.returnWindowDays ||
                  5
                }
                freeShippingThreshold={commerce.freeShippingThreshold}
              />

              <ProductPurchasePanel
                key={defaultVariant?.id ?? product.id}
                initialVariantId={defaultVariant?.id}
                productId={product.id}
                variants={product.variants}
                basePrice={basePrice}
                productName={product.name}
                productText={product.shortDescription || undefined}
                isInWishlist={isInWishlist}
                whatsappNumber={whatsappNumber}
                tryOnImageUrl={tryOnImageUrl}
                jewelleryKind={jewelleryKind}
                weightFallback={
                  typeof (product.attributes as Record<string, unknown> | null)
                    ?.weight === "string"
                    ? String(
                        (product.attributes as Record<string, unknown>).weight,
                      )
                    : typeof (product.attributes as Record<string, unknown> | null)
                          ?.grossWeight === "string"
                      ? String(
                          (product.attributes as Record<string, unknown>)
                            .grossWeight,
                        )
                      : null
                }
                sizeFallback={
                  typeof (product.attributes as Record<string, unknown> | null)
                    ?.size === "string"
                    ? String(
                        (product.attributes as Record<string, unknown>).size,
                      )
                    : null
                }
              />

              <DeliveryPincodeChecker
                processingDays={product.seller?.processingDays}
                freeShippingThreshold={commerce.freeShippingThreshold}
              />

              {customSpec && defaultVariant ? (
                <CustomJewelleryBuilder
                  spec={customSpec}
                  variantId={defaultVariant.id}
                  productName={product.name}
                />
              ) : null}

              <ProductTrustPanel
                productId={product.id}
                productName={product.name}
                inStock={inStock}
                baselinePrice={basePrice}
                variantId={defaultVariant?.id}
              />

              <SellerInfo seller={product.seller} />
            </div>
          </div>

          <div className="mt-14 space-y-6">
            <HowItSitsAid
              productName={product.name}
              categoryName={product.category.name}
              onModelImages={onModelImages}
              tryOnImageUrl={tryOnImageUrl}
            />

            <JewelleryDetails
              name={product.name}
              description={product.description}
              thumbnail={product.thumbnail}
              sku={defaultVariant?.sku}
              certificateNumber={product.certificateNumber}
              certificateUrl={product.certificateUrl}
              basePrice={basePrice}
              compareAtPrice={compareAtPrice}
              taxPercent={Number(product.tax) || 3}
              attributes={
                (product.attributes as Record<string, unknown> | null) ?? null
              }
            />

            {product.policy ? <ProductPolicy policy={product.policy} /> : null}
          </div>

          <div className="mt-14">
            <h2 className="mb-6 font-serif text-2xl text-brand md:text-3xl">
              Customer Reviews
            </h2>
            <div className="grid gap-8 lg:grid-cols-3">
              <div className="lg:col-span-1">
                <ReviewStatsCard stats={reviews.stats} />
              </div>
              <div className="lg:col-span-2">
                <ReviewsList
                  initialReviews={reviews.reviews}
                  productId={product.id}
                  canReply={canManageProductFeedback}
                  isSignedIn={isSignedIn}
                />
              </div>
            </div>
          </div>

          <ProductQA
            productId={product.id}
            productSlug={product.slug}
            initialQuestions={questions}
            isSignedIn={isSignedIn}
            canAnswer={canManageProductFeedback}
          />

          <div className="mt-14 pb-8 md:pb-10">
            <RelatedProducts
              categoryId={product.categoryId}
              currentProductId={product.id}
            />
          </div>

          <RecentlyViewedRail excludeId={product.id} />
          <div className="pb-24 md:pb-28" />
        </div>
      </div>

      <RecentlyViewedTracker
        productId={product.id}
        slug={product.slug}
        name={product.name}
        thumbnail={product.thumbnail}
        price={defaultVariant ? Number(defaultVariant.price) : basePrice}
      />
    </>
  );
}
