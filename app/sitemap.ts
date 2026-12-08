import { MetadataRoute } from "next";
import { getSitemapEntries } from "@/lib/seo/sitemap-data";

/** Always read live catalog — never bake local/seed product URLs into the deploy artifact. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries = await getSitemapEntries();
  return entries.map((entry) => ({
    url: entry.url,
    lastModified: entry.lastModified,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
