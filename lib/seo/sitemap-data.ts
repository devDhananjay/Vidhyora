import { getSeasonalCollections } from "@/lib/catalog/get-seasonal";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getBlogPosts } from "@/lib/content/get-blog-posts";
import { COLLECTION_SLUGS } from "@/lib/catalog/collections";
import { JEWELLERY_TOOLS } from "@/lib/tools/jewellery-tools";
import { getSiteUrl } from "@/lib/site-url";
import { fineTypeWhere, isVerifiedFineType } from "@/lib/products/jewellery-qa";
import { hasReviewedFineProducts } from "@/lib/products/fine-catalogue";
import { isVideoUrl } from "@/lib/media/is-video-url";

const SHARD_SIZE = 500;

const staticPaths = [
  "/", "/products", "/store-locator", "/offers", "/help", "/contact", "/shipping",
  "/returns", "/privacy-policy", "/terms-and-conditions", "/payment-options",
  "/partner", "/ai-stylist", "/virtual-try-on", "/visual-search", "/looks",
  "/gift-finder", "/jewellery-combo", "/video-consultation", "/bridal-studio", "/reels", "/community",
];

const publicProductWhere = {
  status: "ACTIVE",
  approvalStatus: "APPROVED",
  seller: { verificationStatus: "APPROVED" },
} satisfies Prisma.ProductWhereInput;
const publicCategoryWhere = {
  isActive: true,
  OR: [
    { slug: { notIn: ["gold", "diamond"] } },
    { slug: "gold", products: { some: { ...publicProductWhere, ...fineTypeWhere("gold") } } },
    { slug: "diamond", products: { some: { ...publicProductWhere, ...fineTypeWhere("diamond") } } },
  ],
} satisfies Prisma.CategoryWhereInput;

type SitemapEntry = {
  url: string;
  lastModified?: Date;
  images?: string[];
};

function publicUrl(path: string) {
  // Keep homepage canonical aligned with metadata (`https://vidyora.co.in`, no trailing slash).
  if (path === "/" || path === "") return getSiteUrl().replace(/\/$/, "");
  return new URL(path, `${getSiteUrl().replace(/\/$/, "")}/`).href;
}

function cleanImageUrl(value: string | null) {
  if (!value || isVideoUrl(value)) return null;
  try {
    const url = new URL(value, getSiteUrl());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.href.length > 2048) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

async function blogPaths() {
  const posts = await getBlogPosts();
  return ["/blog", ...new Set(posts.flatMap(({ slug }) => (
    slug && slug !== "." && slug !== ".." && !slug.includes("/")
      ? [`/blog/${encodeURIComponent(slug)}`] : []
  )))];
}

const toolPaths = ["/tools", ...JEWELLERY_TOOLS.map(({ slug }) => `/tools/${slug}`)];
async function publicStaticPaths() {
  const festivals = await getSeasonalCollections();
  return festivals.length ? [...staticPaths, "/festivals", ...festivals.map(({ data }) => `/festivals/${data.slug}`)] : staticPaths;
}

async function collectionPaths() {
  const paths = await Promise.all(COLLECTION_SLUGS.map(async (slug) => (
    !isVerifiedFineType(slug) || await hasReviewedFineProducts(slug) ? `/collections/${slug}` : null
  )));
  return paths.filter((path): path is string => path !== null);
}

export async function getSitemapCounts() {
  const [products, categories, blog, collections, pages] = await Promise.all([
    prisma.product.count({ where: publicProductWhere }),
    prisma.category.count({ where: publicCategoryWhere }),
    blogPaths(),
    collectionPaths(),
    publicStaticPaths(),
  ]);
  return {
    products, categories, blog: blog.length,
    collections: collections.length, tools: toolPaths.length, pages: pages.length,
  };
}

export async function getSitemapShards() {
  const counts = await getSitemapCounts();
  const stamped = new Date();
  return Object.entries(counts).flatMap(([section, total]) => (
    Array.from({ length: Math.ceil(total / SHARD_SIZE) }, (_, i) => ({
      url: publicUrl(`/sitemap-${section}-${i + 1}.xml`),
      lastModified: stamped,
    }))
  ));
}

export async function getSitemapEntries(section: string, part: number): Promise<SitemapEntry[]> {
  if (!Number.isSafeInteger(part) || part < 1 || part > 50_000) return [];
  const skip = (part - 1) * SHARD_SIZE;
  if (section === "products") {
    const products = await prisma.product.findMany({
      where: publicProductWhere,
      orderBy: { id: "asc" },
      skip,
      take: SHARD_SIZE,
      select: {
        slug: true, updatedAt: true, thumbnail: true,
        variants: { where: { isActive: true }, orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true } },
        images: { where: { kind: "IMAGE" }, orderBy: { sortOrder: "asc" }, take: 3, select: { url: true } },
      },
    });
    return products.map((product) => ({
      url: publicUrl(`/products/${encodeURIComponent(product.slug)}`),
      lastModified: new Date(Math.max(product.updatedAt.getTime(), product.variants[0]?.updatedAt.getTime() ?? 0)),
      images: [...new Set([product.thumbnail, ...product.images.map(({ url }) => url)]
        .map(cleanImageUrl).filter((url): url is string => Boolean(url)))].slice(0, 3),
    }));
  }
  if (section === "categories") {
    const categories = await prisma.category.findMany({
      where: publicCategoryWhere,
      orderBy: { id: "asc" }, skip, take: SHARD_SIZE,
      select: { slug: true, updatedAt: true },
    });
    return categories.map(({ slug, updatedAt }) => ({
      url: publicUrl(`/categories/${encodeURIComponent(slug)}`), lastModified: updatedAt,
    }));
  }

  const paths = section === "pages" ? await publicStaticPaths()
    : section === "collections" ? await collectionPaths()
      : section === "tools" ? toolPaths
        : section === "blog" ? await blogPaths()
          : [];
  return paths.slice(skip, skip + SHARD_SIZE).map((path) => ({ url: publicUrl(path) }));
}
