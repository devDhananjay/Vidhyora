import type { Prisma } from "@prisma/client";

export const giftMaterials = ["Any", "Stainless Steel", "Sterling Silver", "Gold Plated"] as const;
export const outfitFinishes = ["Auto", "Gold tone", "Silver tone", "Rose tone"] as const;

const materials: Record<Exclude<(typeof giftMaterials)[number], "Any">, string[]> = {
  "Stainless Steel": ["Stainless Steel", "316L Stainless Steel", "Stainless Steel 316L", "304 Stainless Steel", "316L"],
  "Sterling Silver": ["Sterling Silver", "925 Sterling Silver", "Silver 925"],
  "Gold Plated": ["Gold Plated", "Gold-Plated", "Yellow Gold Plated", "Rose Gold Plated", "18K Gold Plated", "PVD Gold Plated"],
};

function recordedValues(keys: string[], values: string[]): Prisma.ProductWhereInput {
  const accepted = [...new Set(values.flatMap((value) => [value, value.toLowerCase(), value.toUpperCase()]))];
  return { OR: keys.flatMap((key) => accepted.map((value) => ({
    attributes: { path: [key], equals: value },
  }))) };
}

export function catalogueMaterialWhere(material: (typeof giftMaterials)[number] = "Any"): Prisma.ProductWhereInput {
  if (material === "Any") return {};
  return recordedValues(
    material === "Gold Plated" ? ["metal", "material", "plating", "finish"] : ["metal", "material", "baseMetal"],
    materials[material],
  );
}

export function catalogueFinishWhere(finish: Exclude<(typeof outfitFinishes)[number], "Auto">): Prisma.ProductWhereInput {
  const values = {
    "Gold tone": ["Gold", "Gold Tone", "Gold Finish", "Yellow Gold", "Gold Plated", "Gold-Plated", "PVD Gold Plated"],
    "Silver tone": ["Silver", "Silver Tone", "Silver Finish", "Silver Plated", "Silver-Plated", "White"],
    "Rose tone": ["Rose", "Rose Gold", "Rose Gold Tone", "Rose Gold Finish", "Rose Gold Plated", "Rose-Gold Plated"],
  }[finish];
  return recordedValues(["colour", "color", "materialColour", "materialColor", "finish", "plating"], values);
}

export const jewelleryStyleTerms = {
  Minimal: /minimal|dainty|small|sleek|delicate/i,
  Classic: /classic|timeless|pearl|simple/i,
  Statement: /statement|bold|chunky|oversize/i,
  Traditional: /traditional|kundan|jhumka|temple/i,
  Modern: /modern|geometric|minimal|layered/i,
};
