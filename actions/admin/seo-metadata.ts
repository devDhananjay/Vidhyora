"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { requireSuperAdmin } from "@/lib/auth-helpers";
import prisma from "@/lib/prisma";
import { metadataSnapshotSchema, parseMetadataTsv, withMetadataUpdates, type MetadataSnapshotRow } from "@/lib/seo/bulk-metadata";

const batchAction = "PRODUCT_SEO_BULK_UPDATE";
const rollbackAction = "PRODUCT_SEO_BULK_RESTORE";
const fields = { id: true, slug: true, metaTitle: true, metaDescription: true, updatedAt: true } as const;

export async function previewProductSeo(raw: string) {
  await requireSuperAdmin();
  if (typeof raw !== "string") return { error: "Enter a TSV file's text." } as const;
  try {
    const edits = parseMetadataTsv(raw);
    const products = await prisma.product.findMany({
      where: { slug: { in: edits.map(({ slug }) => slug) } }, select: fields,
    });
    const rows = edits.flatMap((edit) => {
      const product = products.find(({ slug }) => slug === edit.slug);
      if (!product) return [];
      const before = { metaTitle: product.metaTitle, metaDescription: product.metaDescription };
      const after = withMetadataUpdates(before, edit);
      if (before.metaTitle === after.metaTitle && before.metaDescription === after.metaDescription) return [];
      return [{ id: product.id, slug: product.slug, before, after, version: product.updatedAt.toISOString() }];
    });
    const missing = edits.filter(({ slug }) => !products.some((product) => product.slug === slug)).map(({ slug }) => slug);
    if (missing.length) return { error: `Unknown products: ${missing.join(", ")}` } as const;
    if (!rows.length) return { error: "These entries already match the saved metadata." } as const;
    if (!metadataSnapshotSchema.safeParse(rows).success) {
      return { error: "One or more fields exceed bulk editor limits. Update them individually." } as const;
    }
    return { rows } as const;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not preview changes." } as const;
  }
}

class MetadataConflict extends Error {}

async function changeMetadata(tx: Prisma.TransactionClient, rows: MetadataSnapshotRow[], restore: boolean) {
  const changes: MetadataSnapshotRow[] = [];
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const oldFields = restore ? row.after : row.before;
    const newFields = restore ? row.before : row.after;
    const result = await tx.product.updateMany({
      where: { id: row.id, slug: row.slug, updatedAt: new Date(row.version), ...oldFields },
      data: newFields,
    });
    if (result.count !== 1) throw new MetadataConflict(`${row.slug} changed after the ${restore ? "batch" : "preview"}. No changes were saved.`);
    const current = await tx.product.findUniqueOrThrow({ where: { id: row.id }, select: { updatedAt: true } });
    changes.push({ ...row, version: current.updatedAt.toISOString() });
  }
  return changes;
}

function refreshSeo(rows: MetadataSnapshotRow[]) {
  revalidatePath("/admin/seo");
  revalidatePath("/admin/products");
  for (const row of rows) {
    revalidatePath(`/products/${row.slug}`);
    revalidatePath(`/admin/products/${row.id}`);
  }
}

export async function applyProductSeo(input: unknown) {
  const { user } = await requireSuperAdmin();
  const parsed = metadataSnapshotSchema.safeParse(input);
  if (!parsed.success) return { error: "Preview a valid batch before applying it." } as const;
  try {
    const { id } = await prisma.$transaction(async (tx) => {
      const rows = await changeMetadata(tx, parsed.data, false);
      return tx.auditLog.create({
        data: { actorId: user.id, actorRole: user.role, action: batchAction, entityType: "ProductSeo", metadata: { rows } },
        select: { id: true },
      });
    });
    refreshSeo(parsed.data);
    return { id, count: parsed.data.length } as const;
  } catch (error) {
    if (error instanceof MetadataConflict) return { error: error.message } as const;
    console.error("Bulk product metadata update failed", error);
    return { error: "Could not save the metadata batch." } as const;
  }
}

export async function restoreProductSeo(id: string) {
  const { user } = await requireSuperAdmin();
  if (typeof id !== "string" || !/^[a-z0-9]{16,50}$/.test(id)) return { error: "Invalid batch." } as const;
  try {
    const rows = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AuditLog" WHERE id = ${id} FOR UPDATE`;
      const entry = await tx.auditLog.findFirst({ where: { id, action: batchAction } });
      const previous = await tx.auditLog.findFirst({ where: { entityId: id, action: rollbackAction }, select: { id: true } });
      const snapshot = entry?.metadata;
      const parsed = metadataSnapshotSchema.safeParse(
        snapshot && typeof snapshot === "object" && !Array.isArray(snapshot) ? snapshot.rows : null,
      );
      if (previous || !parsed.success) throw new MetadataConflict("This batch is unavailable or was already restored.");
      await changeMetadata(tx, parsed.data, true);
      await tx.auditLog.create({ data: {
        actorId: user.id, actorRole: user.role, action: rollbackAction, entityType: "ProductSeo", entityId: id,
        metadata: { count: parsed.data.length },
      } });
      return parsed.data;
    });
    refreshSeo(rows);
    return { count: rows.length } as const;
  } catch (error) {
    if (error instanceof MetadataConflict) return { error: error.message } as const;
    console.error("Bulk product metadata restore failed", error);
    return { error: "Could not restore the metadata batch." } as const;
  }
}
