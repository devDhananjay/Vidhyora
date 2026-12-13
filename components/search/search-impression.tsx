"use client";

import { useEffect } from "react";
import { findPublicSearchTopic } from "@/lib/search/search-topics";

export function SearchImpression({ query, resultCount }: { query: string; resultCount: number }) {
  useEffect(() => {
    const topic = findPublicSearchTopic(query);
    if (!topic || resultCount < 1) return;
    void fetch("/api/search/trending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: topic.q, resultCount }),
      keepalive: true,
    }).catch(() => { /* Analytics must not interrupt browsing. */ });
  }, [query, resultCount]);

  return null;
}
