import type { MetadataRoute } from "next";
import { PRIVATE_ROUTE_PREFIXES, siteIndexingEnabled } from "@/lib/seo/indexing";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (!siteIndexingEnabled()) return { rules: { userAgent: "*", disallow: "/" } };

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...PRIVATE_ROUTE_PREFIXES.flatMap((path) => [`${path}$`, `${path}/`, `${path}?`])],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
