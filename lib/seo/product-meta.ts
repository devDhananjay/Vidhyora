function cleanText(value: string | null | undefined) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function clip(value: string, max: number) {
  if (value.length <= max) return value;
  const sliced = value.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export type ProductSeoInput = {
  name: string;
  shortDescription?: string | null;
  description?: string | null;
  categoryName?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
};

export function buildProductSeoMeta(product: ProductSeoInput) {
  const name = cleanText(product.name) || "Jewellery";
  const category = cleanText(product.categoryName);
  const description = cleanText(product.shortDescription) || cleanText(product.description);

  return {
    title: product.metaTitle?.trim() || clip(name, 55),
    description: product.metaDescription?.trim() || clip(
      description || (category
        ? `Explore ${name} in ${category} at VIDYORA. See product details, price and availability.`
        : `Explore ${name} at VIDYORA. See product details, price and availability.`),
      158,
    ),
  };
}
