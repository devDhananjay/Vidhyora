"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { requireSeller } from "@/lib/auth-helpers";
import type { ActionResult } from "@/lib/utils";

export type BulkImportSummary = {
  createdCount: number;
  skippedCount: number;
  errors: string[];
};

function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i];
    const next = csvText[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(current.trim());
      current = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(current.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      current = "";
    } else {
      current += char;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

/**
 * Bulk CSV importer for APPROVED sellers.
 * Expected headers: name,brand,categorySlug,price,sku,stock,shortDescription
 */
export async function bulkImportSellerProducts(
  csvText: string,
): Promise<ActionResult<BulkImportSummary>> {
  try {
    const session = await requireSeller();
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { sellerId: session.user.id },
      select: { verificationStatus: true, businessName: true },
    });

    if (sellerProfile?.verificationStatus !== "APPROVED") {
      return {
        success: false,
        error: "Your seller account must be approved before bulk importing products.",
      };
    }

    const lines = parseCsvLines(csvText);
    if (lines.length < 2) {
      return {
        success: false,
        error: "CSV must contain a header row and at least one product row.",
      };
    }
    if (lines.length > 101) {
      return {
        success: false,
        error: "Maximum 100 rows per bulk import batch.",
      };
    }

    const header = lines[0].map((h) => h.toLowerCase());
    const idx = (name: string) => header.indexOf(name.toLowerCase());

    const iName = idx("name");
    const iCat = idx("categoryslug");
    const iPrice = idx("price");
    const iSku = idx("sku");
    const iStock = idx("stock");
    const iBrand = idx("brand");
    const iDesc = idx("shortdescription");

    if (iName < 0 || iCat < 0 || iPrice < 0 || iSku < 0 || iStock < 0) {
      return {
        success: false,
        error:
          "Required columns: name, categorySlug, price, sku, stock (optional: brand, shortDescription).",
      };
    }

    const categories = await prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, slug: true },
    });
    const catBySlug = new Map(categories.map((c) => [c.slug.toLowerCase(), c.id]));

    let createdCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    for (let r = 1; r < lines.length; r += 1) {
      const cols = lines[r];
      const name = cols[iName]?.trim();
      const catSlug = cols[iCat]?.trim().toLowerCase();
      const price = Number(cols[iPrice]);
      const sku = cols[iSku]?.trim();
      const stock = Math.floor(Number(cols[iStock]));
      const brand = (iBrand >= 0 ? cols[iBrand]?.trim() : "") || sellerProfile.businessName;
      const shortDescription =
        (iDesc >= 0 ? cols[iDesc]?.trim() : "") ||
        `${name} crafted by ${brand}.`;

      if (!name || !catSlug || !sku || !Number.isFinite(price) || price <= 0 || stock < 0) {
        skippedCount += 1;
        errors.push(`Row ${r + 1}: Missing or invalid required field.`);
        continue;
      }

      const categoryId = catBySlug.get(catSlug);
      if (!categoryId) {
        skippedCount += 1;
        errors.push(`Row ${r + 1}: Unknown category slug "${catSlug}".`);
        continue;
      }

      const existingSku = await prisma.productVariant.findUnique({
        where: { sku },
        select: { id: true },
      });
      if (existingSku) {
        skippedCount += 1;
        errors.push(`Row ${r + 1}: SKU "${sku}" already exists.`);
        continue;
      }

      const baseSlug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const slug = `${baseSlug || "piece"}-${Date.now().toString(36)}-${r}`;

      await prisma.product.create({
        data: {
          sellerId: session.user.id,
          categoryId,
          name,
          slug,
          brand,
          shortDescription,
          description: shortDescription,
          basePrice: price,
          status: "DRAFT",
          approvalStatus: "PENDING_APPROVAL",
          variants: {
            create: {
              sku,
              price,
              stock,
              isActive: true,
              attributes: { name: "Standard" },
            },
          },
        },
      });
      createdCount += 1;
    }

    revalidatePath("/seller/products");
    return {
      success: true,
      data: { createdCount, skippedCount, errors: errors.slice(0, 10) },
    };
  } catch (error) {
    console.error("bulkImportSellerProducts error:", error);
    return { success: false, error: "Bulk import failed" };
  }
}
