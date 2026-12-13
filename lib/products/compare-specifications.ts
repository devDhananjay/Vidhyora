export function comparisonIds(raw: string | string[] | undefined) {
  const values = Array.isArray(raw) ? raw[0] : raw;
  return [...new Set((values ?? "").slice(0, 500).split(",").map((id) => id.trim())
    .filter((id) => /^[a-z0-9_-]{1,80}$/i.test(id)))].slice(0, 4);
}

export function comparisonAttribute(attributes: unknown, ...keys: string[]): string | undefined {
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return;
  const entries = Object.entries(attributes);
  for (const key of keys) {
    const value = entries.find(([name]) => name.toLowerCase().replace(/[\s_-]/g, "") === key)?.[1];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
}
