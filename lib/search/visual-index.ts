import { open, realpath } from "node:fs/promises";
import path from "node:path";
import prisma from "@/lib/prisma";
import { embedJewelleryPhoto, VISUAL_EMBEDDING_VERSION } from "@/lib/search/visual-embedding";

const MAX_BYTES = 8 * 1024 * 1024;
const BASE = "https://local.invalid";
const PUBLIC_IMAGE = /^\/(?:images|uploads\/products)\/.+\.(?:png|jpe?g|webp|avif)$/i;

async function readCatalogueImage(source: string): Promise<Buffer> {
  const url = new URL(source, BASE);
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.includes("\\") || pathname.includes("\0") ||
      pathname.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error("Invalid catalogue image path");
  }
  const isUnsplashPhoto =
    url.origin === "https://images.unsplash.com" && /^\/photo-[\w-]+$/.test(pathname);
  if (!PUBLIC_IMAGE.test(pathname) && !isUnsplashPhoto) {
    throw new Error("Unsupported catalogue image path");
  }

  if (source.startsWith("/") && !source.startsWith("//") && url.origin === BASE) {
    const root = await realpath(path.join(process.cwd(), "public"));
    const file = await realpath(path.join(root, pathname));
    if (!file.startsWith(root + path.sep)) throw new Error("Image must be in public assets");
    const handle = await open(file, "r");
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error("Unsupported image file");
      return await handle.readFile();
    } finally {
      await handle.close();
    }
  }

  const allowedOrigins = [
    process.env.STORAGE_PUBLIC_URL,
    process.env.STORAGE_ENDPOINT,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.STORAGE_BUCKET && `https://${process.env.STORAGE_BUCKET}.s3.amazonaws.com`,
  ].flatMap((entry) => {
    try { return entry ? [new URL(entry).origin] : []; }
    catch { return []; }
  });

  if (url.protocol !== "https:" || url.username || url.password ||
      (!isUnsplashPhoto && !allowedOrigins.includes(url.origin))) {
    throw new Error("Image origin is not configured for catalogue indexing");
  }
  const response = await fetch(url, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok || !response.body) throw new Error("Catalogue image download failed");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    let chunk = await reader.read();
    while (!chunk.done) {
      bytes += chunk.value.length;
      if (bytes > MAX_BYTES) throw new Error("Catalogue image is too large");
      chunks.push(chunk.value);
      chunk = await reader.read();
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks, bytes);
}

export async function refreshVisualSearchIndex() {
  const candidates = await prisma.$queryRaw<Array<{ productId: string; sourceUrl: string }>>`
    SELECT p."id" AS "productId", source."url" AS "sourceUrl"
    FROM "Product" p
    JOIN "SellerProfile" s ON s."sellerId" = p."sellerId"
    LEFT JOIN "ProductVisualEmbedding" snapshot ON snapshot."productId" = p."id"
    CROSS JOIN LATERAL (
      SELECT COALESCE(NULLIF(p."thumbnail", ''), (
        SELECT image."url" FROM "ProductImage" image
        WHERE image."productId" = p."id" AND image."kind" = 'IMAGE'
        ORDER BY image."sortOrder", image."id"
        LIMIT 1
      )) AS "url"
    ) source
    WHERE p."status" = 'ACTIVE' AND p."approvalStatus" = 'APPROVED'
      AND s."verificationStatus" = 'APPROVED' AND source."url" IS NOT NULL
      AND (snapshot."productId" IS NULL
        OR snapshot."sourceUrl" <> source."url"
        OR snapshot."version" <> ${VISUAL_EMBEDDING_VERSION}
        OR snapshot."indexedAt" < NOW() - INTERVAL '1 day')
    ORDER BY snapshot."indexedAt" NULLS FIRST, p."id"
    LIMIT 12
  `;

  let indexed = 0;
  for (let offset = 0; offset < candidates.length; offset += 3) {
    const batch = candidates.slice(offset, offset + 3);
    await Promise.all(batch.map(async ({ productId, sourceUrl }) => {
      const vector = await readCatalogueImage(sourceUrl)
        .then(embedJewelleryPhoto)
        .catch(() => []);
      const snapshot = { sourceUrl, vector, version: VISUAL_EMBEDDING_VERSION, indexedAt: new Date() };
      await prisma.productVisualEmbedding.upsert({
        where: { productId },
        create: { productId, ...snapshot },
        update: snapshot,
      });
      if (vector.length > 0) indexed++;
    }));
  }
  return { scanned: candidates.length, indexed };
}
