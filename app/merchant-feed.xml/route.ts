import { merchantCatalogue, merchantFeedEnabled } from "@/lib/merchant/catalogue";
import { merchantItemXml } from "@/lib/merchant/feed";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!merchantFeedEnabled()) return new Response(null, { status: 404 });
  const encoder = new TextEncoder();
  const catalogue = merchantCatalogue();
  const first = await catalogue.next();
  let row = first;
  const queue: string[] = [];
  let started = false;

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!started) {
        controller.enqueue(encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>\n' +
          `<title>VIDYORA Catalogue</title><link>${getSiteUrl()}</link><description>VIDYORA product feed</description>\n`));
        started = true;
        return;
      }
      while (!queue.length && !row.done) {
        queue.push(...row.value.items.map(merchantItemXml));
        row = await catalogue.next();
      }
      if (queue.length) {
        controller.enqueue(encoder.encode(queue.shift()));
      } else {
        controller.enqueue(encoder.encode("</channel></rss>\n"));
        controller.close();
      }
    },
    async cancel() { await catalogue.return(undefined); },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
