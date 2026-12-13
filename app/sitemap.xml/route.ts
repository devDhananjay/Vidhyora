import { siteIndexingEnabled } from "@/lib/seo/indexing";
import { getSitemapShards } from "@/lib/seo/sitemap-data";
import { buildSitemapIndexXml, sitemapResponse } from "@/lib/seo/sitemap-xml";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!siteIndexingEnabled()) return new Response(null, { status: 404 });
  return sitemapResponse(buildSitemapIndexXml(await getSitemapShards()));
}
