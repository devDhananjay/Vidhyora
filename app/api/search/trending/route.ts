import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { safeSchemaQuery } from "@/lib/prisma-safe";
import { getTrendingSearchTopics } from "@/lib/search/search-analytics";
import { findPublicSearchTopic } from "@/lib/search/search-topics";
import { getRequestIp, rateLimit } from "@/lib/security/rate-limit";

export async function GET() {
  const topics = await getTrendingSearchTopics();
  return NextResponse.json({ topics }, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
  });
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > 1024) {
    return new Response(null, { status: 413 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  if (!body || typeof body !== "object" || !("query" in body) || !("resultCount" in body)) {
    return new Response(null, { status: 400 });
  }
  const { query, resultCount } = body;
  if (typeof query !== "string" || query.length > 120 || typeof resultCount !== "number" ||
      !Number.isInteger(resultCount) || resultCount < 1 || resultCount > 2_147_483_647) {
    return new Response(null, { status: 204 });
  }

  const topic = findPublicSearchTopic(query);
  if (!topic) return new Response(null, { status: 204 });

  const ip = await getRequestIp();
  if (rateLimit(`search-topic:${ip}:${topic.q}`, 1, 5 * 60 * 1000).ok) {
    await safeSchemaQuery(() => prisma.searchEvent.create({
      data: { query: topic.q, normalizedQuery: topic.q.toLowerCase(), resultCount },
    }), null);
  }
  return new Response(null, { status: 204 });
}
