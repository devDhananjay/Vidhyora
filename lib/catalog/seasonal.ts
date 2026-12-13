import { z } from "zod";

export const festivalNames = {
  diwali: "Diwali", dhanteras: "Dhanteras", navratri: "Navratri", "durga-puja": "Durga Puja",
  "karwa-chauth": "Karwa Chauth", "raksha-bandhan": "Raksha Bandhan", teej: "Teej", eid: "Eid",
  christmas: "Christmas", "new-year": "New Year", valentine: "Valentine’s Day",
  "mothers-day": "Mother’s Day", "wedding-season": "Wedding Season",
} as const;

export const seasonalSchema = z.object({
  slug: z.custom<keyof typeof festivalNames>((value) => typeof value === "string" && Object.hasOwn(festivalNames, value)),
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(30).max(300),
  productSlugs: z.array(z.string().regex(/^[a-z0-9][a-z0-9_-]{0,159}$/i)).min(2).max(36)
    .refine((slugs) => new Set(slugs).size === slugs.length, "Use different product slugs"),
  banner: z.string().trim().regex(/^\/(?:images|uploads\/homepage)\/[a-z0-9_./-]+\.(?:jpg|jpeg|png|webp|avif)$/i)
    .refine((path) => !path.split("/").includes("..")).optional(),
});
