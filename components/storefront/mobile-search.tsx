"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, Clock, Search, X } from "lucide-react";
import { SEARCH_ICON_BUTTON_CLASS, VoiceSearchButton } from "@/components/storefront/voice-search-button";
import { useVoiceSearch, type VoiceSearchState } from "@/lib/hooks/use-voice-search";
import {
  clearRecentSearches,
  readRecentSearches,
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

const POPULAR: Array<
  | { label: string; q: string; href?: never }
  | { label: string; href: string; q?: never }
> = [
  { label: "Gold necklace", q: "gold necklace" },
  { label: "Diamond rings", q: "diamond ring" },
  { label: "Earrings", q: "earrings" },
  { label: "Bridal", q: "bridal" },
  { label: "Under ₹50k", href: "/collections/under-50k" },
  { label: "Wedding", href: "/collections/wedding" },
];

export function MobileSearchButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [focusInput, setFocusInput] = useState(true);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const voice = useVoiceSearch({
    onFinal: (transcript) => {
      saveRecentSearch(transcript);
      closeSearch();
      router.push(`${ROUTES.search}?q=${encodeURIComponent(transcript)}`);
    },
  });

  function closeSearch() {
    voice.cancel();
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <div className="flex h-11 min-w-0 flex-1 items-center gap-0.5 rounded-xl border border-border bg-white pr-1">
        <button
          ref={triggerRef}
          type="button"
          aria-label="Search jewellery"
          aria-haspopup="dialog"
          aria-expanded={open}
          className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-3 text-left text-sm text-[#6b625c]"
          onClick={() => {
            setFocusInput(true);
            setOpen(true);
          }}
        >
          <Search className="size-[18px] shrink-0 text-brand" strokeWidth={1.75} />
          <span className="truncate">Search jewellery</span>
        </button>
        <Link href="/visual-search" aria-label="Search by photo" className={SEARCH_ICON_BUTTON_CLASS}>
          <Camera className="size-[18px]" strokeWidth={1.75} />
        </Link>
        <VoiceSearchButton
          listening={voice.listening}
          onToggle={() => {
            setFocusInput(!voice.start());
            setOpen(true);
          }}
        />
      </div>
      {open ? (
        <MobileSearchOverlay focusInput={focusInput} voice={voice} onClose={closeSearch} />
      ) : null}
    </>
  );
}

function MobileSearchOverlay({
  focusInput,
  voice,
  onClose,
}: {
  focusInput: boolean;
  voice: VoiceSearchState;
  onClose: () => void;
}) {
  const router = useRouter();
  const { chips, trending } = useSearchTopics(true);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SuggestItem[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setRecent(readRecentSearches());
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => {
      if (focusInput) inputRef.current?.focus();
    }, 50);
    return () => {
      document.body.style.overflow = prev;
      window.clearTimeout(t);
    };
  }, [focusInput]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const q = query.trim();
    if (voice.listening || q.length < 2) {
      setItems([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search/suggest?q=${encodeURIComponent(q)}&limit=10`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("suggest failed");
        const data = (await res.json()) as { items?: SuggestItem[] };
        setItems(Array.isArray(data.items) ? data.items : []);
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") return;
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 200);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, voice.listening]);

  function goSearch(nextQuery = query) {
    const q = nextQuery.trim();
    if (!q) return;
    onClose();
    router.push(`${ROUTES.search}?q=${encodeURIComponent(q)}`);
  }

  if (!mounted) return null;

  const trimmed = query.trim();
  const showResults = !voice.listening && trimmed.length >= 2;

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex flex-col bg-[#faf8f6] md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Search jewellery"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-white px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label="Close search"
          onClick={onClose}
          className="rounded-full p-2 text-neutral-600 hover:bg-neutral-100"
        >
          <ArrowLeft className="size-5" strokeWidth={1.75} />
        </button>
        <form
          className="relative min-w-0 flex-1"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            goSearch();
          }}
        >
          <input
            ref={inputRef}
            type="search"
            name="q"
            value={voice.listening && voice.interim ? voice.interim : query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={
              voice.listening ? "Listening… speak now" : "Search jewellery"
            }
            autoComplete="off"
            enterKeyHint="search"
            aria-autocomplete="list"
            aria-controls={listId}
            aria-label="Search jewellery"
            className={cn(
              "h-11 w-full rounded-xl border border-border bg-[#faf8f6] py-2 pr-21 pl-3 text-base text-neutral-900 outline-none placeholder:text-neutral-500 focus:border-brand [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
              trimmed && "pr-30",
              voice.listening && "border-brand ring-2 ring-brand/15",
            )}
          />
          <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5">
            {trimmed ? (
              <button
                type="button"
                aria-label="Clear search"
                className={SEARCH_ICON_BUTTON_CLASS}
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
              >
                <X className="size-4" strokeWidth={2} />
              </button>
            ) : null}
            <Link
              href="/visual-search"
              onClick={onClose}
              aria-label="Search by photo"
              className={SEARCH_ICON_BUTTON_CLASS}
            >
              <Camera className="size-[18px]" strokeWidth={1.75} />
            </Link>
            <VoiceSearchButton
              listening={voice.listening}
              onToggle={() => {
                if (voice.listening) voice.stop();
                else if (!voice.start()) inputRef.current?.focus();
              }}
            />
          </div>
        </form>
      </div>
      {voice.error ? (
        <p role="status" className="border-b border-border bg-white px-4 py-2 text-xs text-[#8b2e2e]">
          {voice.error}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        {voice.listening ? (
          <div className="px-4 pt-8 text-center">
            <p className="text-sm font-medium text-[#8b2e2e]">Listening…</p>
            <p className="mt-1 text-xs text-neutral-500">
              Speak a product name — results will open below
            </p>
          </div>
        ) : !showResults ? (
          <div className="space-y-6 px-4 pt-5">
            {recent.length > 0 ? (
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <p className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.18em] text-[#c4a574] uppercase">
                    <Clock className="size-3" />
                    Recent searches
                  </p>
                  <button
                    type="button"
                    onClick={() => setRecent(clearRecentSearches())}
                    className="text-xs text-[#8b2e2e]"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recent.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        saveRecentSearch(term);
                        onClose();
                        router.push(`${ROUTES.search}?q=${encodeURIComponent(term)}`);
                      }}
                      className="rounded-full border border-neutral-200 bg-[#faf8f6] px-3.5 py-2 text-sm text-neutral-800"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <p className="mb-3 text-[11px] tracking-[0.18em] text-[#c4a574] uppercase">
                {trending ? "Trending searches" : "Suggested searches"}
              </p>
              <div className="flex flex-wrap gap-2">
                {chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      saveRecentSearch(chip.q);
                      onClose();
                      router.push(`${ROUTES.search}?q=${encodeURIComponent(chip.q)}`);
                    }}
                    className="rounded-full border border-[#ead9c4] bg-white px-3.5 py-2 text-sm text-neutral-800"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-3 text-[11px] tracking-[0.18em] text-[#c4a574] uppercase">
                Popular categories
              </p>
              <div className="flex flex-wrap gap-2">
                {POPULAR.map((item) =>
                  item.href ? (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={onClose}
                      className="rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-sm text-neutral-800"
                    >
                      {item.label}
                    </Link>
                  ) : (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        const query = item.q ?? item.label;
                        saveRecentSearch(query);
                        onClose();
                        router.push(`${ROUTES.search}?q=${encodeURIComponent(query)}`);
                      }}
                      className="rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-sm text-neutral-800"
                    >
                      {item.label}
                    </button>
                  ),
                )}
              </div>
            </div>
          </div>
        ) : (
          <div id={listId} role="listbox" className="pt-1">
            {loading && items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-neutral-500">Searching…</p>
            ) : items.length === 0 ? (
              <div className="px-4 py-6">
                <p className="text-sm text-neutral-600">
                  No matches for “{trimmed}”
                </p>
                <button
                  type="button"
                  className="mt-3 text-sm font-medium text-[#8b2e2e]"
                  onClick={() => goSearch()}
                >
                  Search all jewellery
                </button>
              </div>
            ) : (
              <ul>
                {items.map((item) => (
                  <li key={item.id} role="option" aria-selected={false}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#f7f1ea]"
                      onClick={() => {
                        saveRecentSearch(query);
                        onClose();
                        router.push(`/products/${item.slug}`);
                      }}
                    >
                      <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[#eef3f2]">
                        {item.image ? (
                          <Image
                            src={item.image}
                            alt=""
                            fill
                            className="object-cover"
                            sizes="56px"
                          />
                        ) : (
                          <span className="flex size-full items-center justify-center font-serif text-xs text-neutral-400">
                            V
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] text-neutral-900">
                          {splitHighlightSegments(item.name, query).map((seg, idx) =>
                            seg.match ? (
                              <mark
                                key={`${idx}-${seg.text}`}
                                className="rounded bg-[#f6ebe8] px-0.5 font-medium text-[#8b2e2e]"
                              >
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={`${idx}-${seg.text}`}>{seg.text}</span>
                            ),
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-neutral-500">
                          {item.brand} · {item.priceLabel}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="mt-1 flex w-full items-center justify-between border-t border-neutral-100 bg-white px-4 py-3.5 text-left text-sm text-[#8b2e2e]"
              onClick={() => goSearch()}
            >
              <span>Search for “{trimmed}”</span>
              <Search className="size-4 opacity-70" />
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
