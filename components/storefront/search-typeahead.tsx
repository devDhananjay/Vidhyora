"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Clock, Search, Sparkles, TrendingUp, X } from "lucide-react";
import { VoiceSearchButton } from "@/components/storefront/voice-search-button";
import { useVoiceSearch } from "@/lib/hooks/use-voice-search";
import {
  clearRecentSearches,
  readRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
  splitHighlightSegments,
} from "@/lib/search/recent-searches";
import { ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useSearchTopics } from "@/lib/hooks/use-search-topics";

type SuggestItem = {
  id: string;
  name: string;
  slug: string;
  brand: string;
  priceLabel: string;
  image: string | null;
};

type SuggestCategory = {
  name: string;
  slug: string;
};

type SuggestCollection = {
  slug: string;
  title: string;
};

type SearchTypeaheadProps = {
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  compact?: boolean;
};

function HighlightedName({ name, query }: { name: string; query: string }) {
  const segments = splitHighlightSegments(name, query);
  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={`${i}-${seg.text}`}
            className="rounded bg-[#f6ebe8] px-0.5 font-medium text-[#8b2e2e]"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={`${i}-${seg.text}`}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function SearchTypeahead({
  className,
  inputClassName,
  placeholder = "Search necklace, ring, earrings…",
  compact = false,
}: SearchTypeaheadProps) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const suppressSuggestionsRef = useRef(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SuggestItem[]>([]);
  const [categories, setCategories] = useState<SuggestCategory[]>([]);
  const [collections, setCollections] = useState<SuggestCollection[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const { chips, trending } = useSearchTopics(open);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    setRecent(readRecentSearches());
  }, []);

  const voice = useVoiceSearch({
    onFinal: (transcript) => {
      suppressSuggestionsRef.current = true;
      setQuery(transcript);
      setRecent(saveRecentSearch(transcript));
      setOpen(false);
      setItems([]);
      window.setTimeout(() => {
        router.push(`${ROUTES.search}?q=${encodeURIComponent(transcript)}`);
      }, 50);
    },
  });

  useEffect(() => {
    if (voice.listening) {
      suppressSuggestionsRef.current = true;
      setOpen(false);
      setItems([]);
      setActiveIndex(-1);
    }
  }, [voice.listening]);

  useEffect(() => {
    const q = query.trim();
    if (suppressSuggestionsRef.current || voice.listening || q.length < 2) {
      if (suppressSuggestionsRef.current || voice.listening) {
        setItems([]);
        setCategories([]);
        setCollections([]);
        setOpen(false);
        setLoading(false);
        setActiveIndex(-1);
      } else if (q.length < 2) {
        setItems([]);
        setCategories([]);
        setCollections([]);
        setLoading(false);
        setActiveIndex(-1);
      }
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search/suggest?q=${encodeURIComponent(q)}&limit=8`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("suggest failed");
        if (suppressSuggestionsRef.current || voice.listening) return;
        const data = (await res.json()) as {
          items?: SuggestItem[];
          categories?: SuggestCategory[];
          collections?: SuggestCollection[];
        };
        setItems(Array.isArray(data.items) ? data.items : []);
        setCategories(Array.isArray(data.categories) ? data.categories : []);
        setCollections(Array.isArray(data.collections) ? data.collections : []);
        setOpen(true);
        setActiveIndex(-1);
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") return;
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, voice.listening]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function goSearch(nextQuery = query) {
    const q = nextQuery.trim();
    if (!q) return;
    setRecent(saveRecentSearch(q));
    setOpen(false);
    router.push(`${ROUTES.search}?q=${encodeURIComponent(q)}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      if (voice.listening) voice.stop();
      return;
    }
    if (!open || items.length === 0) {
      if (event.key === "Enter") {
        event.preventDefault();
        goSearch();
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % items.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i <= 0 ? items.length - 1 : i - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const active = activeIndex >= 0 ? items[activeIndex] : null;
      if (active) {
        setRecent(saveRecentSearch(query));
        setOpen(false);
        router.push(`/products/${active.slug}`);
        return;
      }
      goSearch();
    }
  }

  const trimmed = query.trim();
  const hasTypedQuery = trimmed.length >= 2;
  const showPanel = open && !voice.listening && !suppressSuggestionsRef.current;
  const displayValue = voice.listening && voice.interim ? voice.interim : query;

  return (
    <div
      ref={rootRef}
      className={cn("relative w-full", className)}
      role="combobox"
      aria-expanded={showPanel}
      aria-haspopup="listbox"
      aria-controls={listId}
    >
      <form
        action={ROUTES.search}
        onSubmit={(event) => {
          event.preventDefault();
          goSearch();
        }}
        className="relative"
        role="search"
      >
        <input
          type="search"
          name="q"
          value={displayValue}
          onChange={(event) => {
            suppressSuggestionsRef.current = false;
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (!suppressSuggestionsRef.current && !voice.listening) {
              setRecent(readRecentSearches());
              setOpen(true);
            }
          }}
          onKeyDown={onKeyDown}
          placeholder={voice.listening ? "Listening… speak now" : placeholder}
          autoComplete="off"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-label="Search jewellery"
          className={cn(
            "h-10 w-full rounded-full border border-border bg-card py-2 pl-11 pr-20 text-sm text-foreground outline-none placeholder:text-muted-foreground transition-[padding,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-brand [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
            compact && "h-9 pl-10 pr-16 shadow-sm",
            voice.listening && "border-brand ring-2 ring-brand/15",
            inputClassName,
          )}
        />
        <button
          type="submit"
          className={cn(
            "absolute top-1/2 left-2 inline-flex size-8 -translate-y-1/2 items-center justify-center text-brand hover:text-brand/80",
            compact && "left-1.5 size-7",
          )}
          aria-label="Search"
        >
          <Search className={cn("size-4", compact && "size-3.5")} strokeWidth={1.75} />
        </button>
        <div
          className={cn(
            "absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5",
            compact && "right-1",
          )}
        >
          <Link
            href="/visual-search"
            aria-label="Search by photo"
            title="Search by photo"
            className="inline-flex size-7 items-center justify-center rounded-full text-brand/80 transition hover:bg-brand/10 hover:text-brand"
          >
            <Camera className="size-4" strokeWidth={1.75} />
          </Link>
          <VoiceSearchButton
            supported={voice.supported}
            listening={voice.listening}
            onToggle={() => {
              if (voice.listening) {
                voice.stop();
              } else {
                suppressSuggestionsRef.current = true;
                setOpen(false);
                setItems([]);
                voice.start();
              }
            }}
            size="sm"
          />
        </div>
      </form>

      {voice.error ? (
        <p className="mt-1.5 px-1 text-[11px] text-[#8b2e2e]">{voice.error}</p>
      ) : null}

      {showPanel ? (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-[60] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-[0_18px_40px_rgba(43,26,22,0.14)]"
        >
          {!hasTypedQuery ? (
            <div className="space-y-4 p-4">
              {recent.length > 0 ? (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.14em] text-neutral-500 uppercase">
                      <Clock className="size-3" />
                      Recent searches
                    </span>
                    <button
                      type="button"
                      onClick={() => setRecent(clearRecentSearches())}
                      className="text-[11px] text-[#8b2e2e] hover:underline"
                    >
                      Clear all
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recent.map((term) => (
                      <span
                        key={term}
                        className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-[#faf8f6] pl-3 pr-1.5 py-1 text-xs text-neutral-800"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setQuery(term);
                            goSearch(term);
                          }}
                          className="hover:text-[#8b2e2e]"
                        >
                          {term}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecent(removeRecentSearch(term))}
                          aria-label={`Remove ${term}`}
                          className="rounded-full p-0.5 text-neutral-400 hover:text-neutral-700"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.14em] text-[#b08d57] uppercase">
                  <TrendingUp className="size-3" />
                  {trending ? "Trending searches" : "Suggested searches"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {chips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setQuery(chip.q);
                        goSearch(chip.q);
                      }}
                      className="rounded-full border border-[#ead9c4] bg-white px-3 py-1.5 text-xs text-neutral-700 transition hover:border-[#8b2e2e]/40 hover:text-[#8b2e2e]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : loading && items.length === 0 ? (
            <p className="px-4 py-3 text-sm text-neutral-500">Searching…</p>
          ) : items.length === 0 &&
            categories.length === 0 &&
            collections.length === 0 ? (
            <p className="px-4 py-3 text-sm text-neutral-500">
              No matches — press Enter to search all jewellery
            </p>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto">
              {categories.length > 0 || collections.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 border-b border-neutral-100 bg-[#faf8f6] px-3 py-2.5">
                  {categories.map((cat) => (
                    <Link
                      key={cat.slug}
                      href={`/categories/${cat.slug}`}
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#ead9c4] bg-white px-2.5 py-1 text-[11px] font-medium text-[#8b2e2e] hover:bg-[#f6ebe8]"
                    >
                      {cat.name}
                    </Link>
                  ))}
                  {collections.map((col) => (
                    <Link
                      key={col.slug}
                      href={`/collections/${col.slug}`}
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#ead9c4] bg-white px-2.5 py-1 text-[11px] text-neutral-700 hover:border-[#8b2e2e]/40 hover:text-[#8b2e2e]"
                    >
                      <Sparkles className="size-2.5 text-[#c5a46e]" />
                      {col.title}
                    </Link>
                  ))}
                </div>
              ) : null}

              <ul className="py-1">
                {items.map((item, index) => (
                  <li key={item.id} role="option" aria-selected={index === activeIndex}>
                    <Link
                      href={`/products/${item.slug}`}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 transition-colors",
                        index === activeIndex
                          ? "bg-[#f7f1ea]"
                          : "hover:bg-[#faf7f3]",
                      )}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => {
                        setRecent(saveRecentSearch(query));
                        setOpen(false);
                      }}
                    >
                      <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-[#eef3f2]">
                        {item.image ? (
                          <Image
                            src={item.image}
                            alt=""
                            fill
                            className="object-cover"
                            sizes="44px"
                          />
                        ) : (
                          <span className="flex size-full items-center justify-center font-serif text-[10px] text-neutral-400">
                            V
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-neutral-900">
                          <HighlightedName name={item.name} query={query} />
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-neutral-500">
                          {item.brand} · {item.priceLabel}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => goSearch()}
                className="flex w-full items-center justify-between border-t border-neutral-100 px-3 py-2.5 text-left text-xs font-medium text-[#8b2e2e] hover:bg-[#faf7f3]"
              >
                <span>View all results for &ldquo;{trimmed}&rdquo;</span>
                <Search className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
