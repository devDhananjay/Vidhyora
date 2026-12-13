import { siteIndexingEnabled } from "@/lib/seo/indexing";
import { getSitemapEntries } from "@/lib/seo/sitemap-data";
import { buildSitemapXml, sitemapResponse } from "@/lib/seo/sitemap-xml";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ section: string; part: string }> },
) {
  const { section, part } = await params;
  const pathname = new URL(request.url).pathname;
  if (!siteIndexingEnabled() || !/^[1-9]\d{0,4}$/.test(part) ||
      pathname !== `/sitemap-${section}-${part}.xml`) {
    return new Response(null, { status: 404 });
  }
  const entries = await getSitemapEntries(section, Number(part));
  return entries.length ? sitemapResponse(buildSitemapXml(entries)) : new Response(null, { status: 404 });
}
