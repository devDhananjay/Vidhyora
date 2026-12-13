"use client";

import { useEffect, useState } from "react";
import { SUGGESTED_SEARCH_CHIPS } from "@/lib/search/search-topics";

export function useSearchTopics(open: boolean) {
  const [topics, setTopics] = useState<typeof SUGGESTED_SEARCH_CHIPS | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/search/trending", { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) {
          const data: { topics: typeof SUGGESTED_SEARCH_CHIPS } = await response.json();
          setTopics(data.topics);
        }
      })
      .catch(() => { /* Suggested searches remain available. */ });
    return () => controller.abort();
  }, [open]);

  return topics?.length
    ? { chips: topics, trending: true }
    : { chips: SUGGESTED_SEARCH_CHIPS, trending: false };
}
