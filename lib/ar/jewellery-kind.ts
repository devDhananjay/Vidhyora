export type TryOnJewelleryKind = "earring" | "necklace" | "ring" | "bangle" | "nose";

function classifyJewellery(label: string): TryOnJewelleryKind | null {
  const text = label.toLowerCase();
  if (/\b(?:nose|nostril|nath)\b/.test(text)) return "nose";
  if (/\b(?:earrings?|ear\s+rings?|jhumk[ai]s?)\b/.test(text)) return "earring";
  if (/\b(?:necklaces?|chokers?|mangalsutras?|haars?)\b/.test(text)) return "necklace";
  if (/\b(?:bangles?|bracelets?|kadas?|kangans?)\b/.test(text)) return "bangle";
  if (/\b(?:rings?|finger|bands?)\b/.test(text)) return "ring";
  if (/\b(?:pendants?|chains?)\b/.test(text)) return "necklace";
  if (/\b(?:hoops?|studs?|balis?)\b/.test(text)) return "earring";
  return null;
}

export function inferTryOnJewelleryKind(name: string, category: string) {
  return classifyJewellery(name) ?? classifyJewellery(category);
}
