"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type CompareProductSummary = {
  id: string;
  slug: string;
  name: string;
  price: number;
  image: string | null;
};

type CompareContextValue = {
  items: CompareProductSummary[];
  isCompared: (id: string) => boolean;
  toggleCompare: (item: CompareProductSummary) => void;
  removeCompare: (id: string) => void;
  clearCompare: () => void;
};

const STORAGE_KEY = "vidyora-compare-items";
const MAX_COMPARE = 4;

const CompareContext = createContext<CompareContextValue | null>(null);

export function CompareProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CompareProductSummary[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      setItems(
        parsed
          .filter(
            (entry): entry is CompareProductSummary =>
              Boolean(
                entry &&
                  typeof entry === "object" &&
                  typeof (entry as CompareProductSummary).id === "string" &&
                  typeof (entry as CompareProductSummary).slug === "string",
              ),
          )
          .slice(0, MAX_COMPARE),
      );
    } catch {
      // ignore storage failures
    }
  }, []);

  const persist = useCallback((next: CompareProductSummary[]) => {
    setItems(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const isCompared = useCallback(
    (id: string) => items.some((item) => item.id === id),
    [items],
  );

  const toggleCompare = useCallback(
    (item: CompareProductSummary) => {
      const exists = items.some((entry) => entry.id === item.id);
      if (exists) {
        persist(items.filter((entry) => entry.id !== item.id));
        return;
      }
      const next = [...items, item].slice(-MAX_COMPARE);
      persist(next);
    },
    [items, persist],
  );

  const removeCompare = useCallback(
    (id: string) => {
      persist(items.filter((entry) => entry.id !== id));
    },
    [items, persist],
  );

  const clearCompare = useCallback(() => {
    persist([]);
  }, [persist]);

  return (
    <CompareContext.Provider
      value={{ items, isCompared, toggleCompare, removeCompare, clearCompare }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare() {
  const ctx = useContext(CompareContext);
  if (!ctx) {
    return {
      items: [] as CompareProductSummary[],
      isCompared: () => false,
      toggleCompare: () => {},
      removeCompare: () => {},
      clearCompare: () => {},
    };
  }
  return ctx;
}
