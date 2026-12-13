import { merchantVariantUrl } from "./variant-url";
import { imageUrlsForProduct, sellableStock } from "@/lib/products/product-card-data";

type Variant = {
  id: string;
  sku: string;
  price: number;
  compareAtPrice?: number | null;
  stock: number;
  reservedStock: number;
  attributes: unknown;
};

type CatalogueProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand: string;
  thumbnail: string | null;
  compareAtPrice?: number | null;
  category: { name: string };
  attributes: unknown;
  images: Array<{ url: string; kind: string; variantId: string | null }>;
  variants: Variant[];
};

export const merchantVariantDimensions = ["color", "size", "material", "pattern"] as const;
type Dimension = (typeof merchantVariantDimensions)[number];

function read(attributes: unknown, ...keys: string[]): string | undefined {
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return;
  const entries = Object.entries(attributes);
  for (const key of keys) {
    const value = entries.find(([name]) => name.toLowerCase().replace(/[ _-]/g, "") === key)?.[1];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
}

function dimensions(attributes: unknown): Partial<Record<Dimension, string>> {
  return {
    color: read(attributes, "color", "colour", "materialcolour", "materialcolor"),
    size: read(attributes, "size", "ringsize", "banglesize", "necklacelength"),
    material: read(attributes, "material", "basemetal", "metal"),
    pattern: read(attributes, "pattern"),
  };
}

function verifiedImageUrl(source: string, origin: string) {
  try {
    const url = new URL(source, origin);
    if (url.protocol !== "https:" || url.username || url.password || url.href.length > 2000) return;
    return url.href;
  } catch {
    return;
  }
}

function normalizeText(value: string, max: number) {
  return value.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const gtinLengths = [8, 12, 13, 14];

function validGtin(value: string | undefined) {
  if (!value || !/^\d+$/.test(value) || !gtinLengths.includes(value.length)) return;
  const sum = [...value].reverse().slice(1).reduce((acc, digit, i) => acc + Number(digit) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === Number(value.at(-1)) ? value : undefined;
}


export type MerchantItem = {
  id: string;
  title: string;
  description: string;
  link: string;
  image: string;
  additionalImages: string[];
  availability: "in_stock" | "out_of_stock";
  price: number;
  salePrice?: number;
  brand: string;
  productType: string;
  group?: string;
  attributes: Partial<Record<Dimension, string>>;
  gtin?: string;
  mpn?: string;
};

export function makeMerchantItems(product: CatalogueProduct, origin: string) {
  const items: MerchantItem[] = [];
  const issues: Array<{ sku?: string; reason: string }> = [];
  if (!product.variants.length) return { items, issues: [{ reason: "No active SKU" }] };

  const grouped = product.variants.length > 1;
  const variantDimensions = product.variants.map((variant) => dimensions(variant.attributes));
  const sharedDimensions = merchantVariantDimensions.filter((key) => variantDimensions.every((attrs) => attrs[key]));
  const combinations = new Set(variantDimensions.map((attrs) => JSON.stringify(sharedDimensions.map((key) => attrs[key]?.toLowerCase()))));
  if (grouped && (sharedDimensions.length === 0 || combinations.size !== product.variants.length)) {
    return { items, issues: [{ reason: "Variants need distinct, recorded size, colour, material or pattern" }] };
  }

  for (const [index, variant] of product.variants.entries()) {
    const variantImages = product.images.filter((image) => image.variantId === variant.id);
    const commonImages = product.images.filter((image) => !image.variantId);
    const sources = [
      ...imageUrlsForProduct({ images: variantImages }),
      ...imageUrlsForProduct({ thumbnail: product.thumbnail, images: commonImages }),
    ];
    const images = [...new Set(sources.map((url) => verifiedImageUrl(url, origin)))].filter((url): url is string => Boolean(url));
    const title = normalizeText(product.name, 150);
    const description = normalizeText(product.description, 5000);
    const brand = normalizeText(product.brand, 70);
    if (!variant.sku.trim() || variant.sku.length > 50 || !title || !description || !brand || !images.length ||
      !Number.isFinite(variant.price) || variant.price <= 0) {
      issues.push({ sku: variant.sku, reason: "Missing or invalid SKU, title, description, brand, image or price" });
      continue;
    }

    const listPrice = variant.compareAtPrice ?? (!grouped ? product.compareAtPrice : null);
    const sale = listPrice != null && Number.isFinite(listPrice) && listPrice > variant.price;
    const fields = dimensions(product.attributes);
    for (const key of merchantVariantDimensions) {
      if (variantDimensions[index][key]) fields[key] = variantDimensions[index][key];
    }
    const gtin = validGtin(read(variant.attributes, "gtin", "ean", "upc") ??
      (!grouped ? read(product.attributes, "gtin", "ean", "upc") : undefined));
    const mpn = read(variant.attributes, "mpn") ?? (!grouped ? read(product.attributes, "mpn") : undefined);

    items.push({
      id: variant.sku,
      title, description, brand,
      link: new URL(merchantVariantUrl(product.slug, variant.sku), origin).href,
      image: images[0], additionalImages: images.slice(1, 11),
      availability: sellableStock(variant) ? "in_stock" : "out_of_stock",
      price: sale ? listPrice : variant.price,
      salePrice: sale ? variant.price : undefined,
      productType: product.category.name,
      group: grouped ? product.id : undefined,
      attributes: fields,
      gtin,
      mpn: mpn && mpn.length <= 70 ? mpn : undefined,
    });
  }
  return { items, issues };
}

function xml(text: string) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function merchantItemXml(item: MerchantItem) {
  const attributes = [
    ["id", item.id], ["title", item.title], ["description", item.description],
    ["link", item.link], ["image_link", item.image],
    ...item.additionalImages.map((url) => ["additional_image_link", url]),
    ["availability", item.availability], ["condition", "new"],
    ["price", `${item.price.toFixed(2)} INR`],
    ["sale_price", item.salePrice != null ? `${item.salePrice.toFixed(2)} INR` : undefined],
    ["brand", item.brand], ["product_type", item.productType], ["item_group_id", item.group],
    ["gtin", item.gtin], ["mpn", item.mpn], ...Object.entries(item.attributes),
  ];
  return `<item>${attributes.filter(([, value]) => Boolean(value)).map(([name, value]) =>
    `<g:${name}>${xml(value!)}</g:${name}>`).join("")}</item>\n`;
}
