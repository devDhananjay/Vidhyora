import type { MetadataRoute } from "next";
import { PRIVATE_ROUTE_PREFIXES, siteIndexingEnabled } from "@/lib/seo/indexing";
import { getSitemapShards } from "@/lib/seo/sitemap-data";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!siteIndexingEnabled()) return { rules: { userAgent: "*", disallow: "/" } };

  const origin = getSiteUrl().replace(/\/$/, "");
  const privatePaths = PRIVATE_ROUTE_PREFIXES.flatMap((path) => [
    `${path}$`,
    `${path}/`,
    `${path}?`,
  ]);
  const shards = await getSitemapShards();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", ...privatePaths],
      },
      {
        userAgent: "Googlebot",
        allow: ["/", "/uploads/"],
        disallow: ["/api/", ...privatePaths],
      },
      {
        userAgent: "Googlebot-Image",
        allow: ["/", "/uploads/"],
        disallow: ["/api/", ...privatePaths],
      },
    ],
    // List child sitemaps too so Search Console discovers URLs faster than index-only.
    sitemap: [origin + "/sitemap.xml", ...shards.map((shard) => shard.url)],
  };
}
