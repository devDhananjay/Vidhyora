import type { Metadata } from "next";
import { APP_NAME, BRAND_OG_IMAGE_SRC, SEO_BRAND_NAME } from "@/lib/constants";

export function publicPageMetadata({
  title,
  description,
  path,
  image = BRAND_OG_IMAGE_SRC,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  image?: string;
  type?: "website" | "article";
}): Metadata {
  const branded = /\bvidyora\b/i.test(title) ? title : `${title} | ${APP_NAME}`;
  return {
    title: { absolute: branded },
    description,
    alternates: { canonical: path },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    openGraph: {
      type, title: branded, description, url: path, siteName: SEO_BRAND_NAME,
      locale: "en_IN", images: [{ url: image, alt: title }],
    },
    twitter: { card: "summary_large_image", title: branded, description, images: [image] },
  };
}
