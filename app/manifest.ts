import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vidyora — Anti-Tarnish & Fine Indian Jewellery",
    short_name: "Vidyora",
    description:
      "Shop anti-tarnish stainless steel fashion jewellery, curated bridal looks, AI Stylist & Virtual Try-On on Vidyora.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf8f6",
    theme_color: "#8b2e2e",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
