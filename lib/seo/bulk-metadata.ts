import { z } from "zod";

const metadataFields = z.object({
  metaTitle: z.string().max(500).nullable(),
  metaDescription: z.string().max(20_000).nullable(),
});

const updateFields = z.object({
  metaTitle: z.string().trim().max(120).nullable(),
  metaDescription: z.string().trim().max(500).nullable(),
});

export const metadataSnapshotRow = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  before: metadataFields,
  after: updateFields,
  version: z.string().datetime(),
});

export const metadataSnapshotSchema = z.array(metadataSnapshotRow).min(1).max(40)
  .refine((rows) => new Set(rows.map(({ id }) => id)).size === rows.length);
export type MetadataSnapshotRow = z.infer<typeof metadataSnapshotRow>;
export type MetadataChange = { slug: string; metaTitle?: string | null; metaDescription?: string | null };

export function parseMetadataTsv(source: string): MetadataChange[] {
  const lines = source.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  if (lines.shift() !== "slug\ttitle\tdescription" || !lines.length || lines.length > 40 || source.length > 30_000) {
    throw new Error("Use a slug, title and description TSV header and between 1 and 40 product rows.");
  }
  const edits: MetadataChange[] = [];
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const columns = line.split("\t");
    const [slug, title, description] = columns.map((value) => value.trim());
    if (columns.length !== 3 || !slug || !/^[\p{L}\p{N}][\p{L}\p{N}\-_]{0,180}$/u.test(slug) ||
        seen.has(slug) || title.length > 120 || description.length > 500 || (!title && !description)) {
      throw new Error(`Check the slug, title and description on row ${index + 2}.`);
    }
    seen.add(slug);
    edits.push({
      slug,
      metaTitle: title === "[clear]" ? null : title || undefined,
      metaDescription: description === "[clear]" ? null : description || undefined,
    });
  }
  return edits;
}

export function withMetadataUpdates(
  current: z.infer<typeof metadataFields>,
  requested: MetadataChange,
) {
  return {
    metaTitle: requested.metaTitle !== undefined ? requested.metaTitle : current.metaTitle,
    metaDescription: requested.metaDescription !== undefined ? requested.metaDescription : current.metaDescription,
  };
}
