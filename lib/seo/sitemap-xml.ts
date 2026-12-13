const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>';
const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";

function escapeXml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildSitemapIndexXml(urls: string[]) {
  const rows = urls.map((url) => `<sitemap><loc>${escapeXml(url)}</loc></sitemap>`).join("\n");
  return `${XML_HEADER}\n<sitemapindex xmlns="${SITEMAP_NS}">\n${rows}\n</sitemapindex>\n`;
}

export function buildSitemapXml(entries: Array<{ url: string; lastModified?: Date; images?: string[] }>) {
  const rows = entries.map(({ url, lastModified, images }) => {
    const lastmod = lastModified && Number.isFinite(lastModified.getTime())
      ? `<lastmod>${lastModified.toISOString()}</lastmod>` : "";
    const media = (images ?? []).map((image) => (
      `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>`
    )).join("");
    return `<url><loc>${escapeXml(url)}</loc>${lastmod}${media}</url>`;
  }).join("\n");
  return `${XML_HEADER}\n<urlset xmlns="${SITEMAP_NS}" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${rows}\n</urlset>\n`;
}

export function sitemapResponse(xml: string) {
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=300" },
  });
}
