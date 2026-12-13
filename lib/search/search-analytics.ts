import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { findPublicSearchTopic } from "@/lib/search/search-topics";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getTrendingSearchTopics() {
  const groups = await safeSchemaQuery(
    () => prisma.searchEvent.groupBy({
      by: ["normalizedQuery"],
      where: { createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) }, resultCount: { gt: 0 } },
      _count: { normalizedQuery: true },
      orderBy: [{ _count: { normalizedQuery: "desc" } }, { normalizedQuery: "asc" }],
      take: 12,
    }),
    [],
  );

  return groups
    .filter((group) => group._count.normalizedQuery >= 3)
    .map((group) => findPublicSearchTopic(group.normalizedQuery))
    .filter((topic) => topic !== undefined)
    .slice(0, 6);
}
