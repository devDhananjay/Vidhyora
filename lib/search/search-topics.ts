export const SUGGESTED_SEARCH_CHIPS: Array<{ label: string; q: string }> = [
  { label: "Earrings under ₹500", q: "Gold finish earrings under 500" },
  { label: "Anti-tarnish rings", q: "Daily wear anti-tarnish rings" },
  { label: "Office wear", q: "Office wear jewellery" },
  { label: "Haldi jewellery", q: "Haldi function jewellery" },
  { label: "Gifts under ₹999", q: "Gift for wife under 999" },
  { label: "College wear", q: "Simple jewellery for college girls" },
];

const PUBLIC_SEARCH_TOPICS = [
  ...SUGGESTED_SEARCH_CHIPS,
  { label: "Earrings", q: "earrings" },
  { label: "Rings", q: "rings" },
  { label: "Necklaces", q: "necklaces" },
  { label: "Bracelets", q: "bracelets" },
  { label: "Bangles", q: "bangles" },
  { label: "Wedding jewellery", q: "wedding jewellery" },
  { label: "Daily wear jewellery", q: "daily wear jewellery" },
  { label: "Gold necklace", q: "gold necklace" },
  { label: "Diamond rings", q: "diamond ring" },
];

function normalizeTopic(query: string) {
  return query.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function findPublicSearchTopic(query: string) {
  const normalized = normalizeTopic(query);
  return PUBLIC_SEARCH_TOPICS.find(
    ({ label, q }) => normalizeTopic(q) === normalized || normalizeTopic(label) === normalized,
  );
}
