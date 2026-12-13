"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { matchOutfit } from "@/actions/tools/match-outfit";
import { outfitQuestions } from "@/lib/tools/outfit-matcher";
import { sendStorefrontEvent } from "@/lib/analytics/storefront";
import { formatCurrency } from "@/lib/utils";

export function OutfitMatcher() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof matchOutfit>> | null>(null);
  return (
    <div className="space-y-5">
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        start(async () => {
          try {
            const response = await matchOutfit(values);
            setResult(response);
            if (!("error" in response)) sendStorefrontEvent("use_jewellery_tool", { tool_name: "outfit-jewellery-matcher" });
          } catch {
            setResult({ error: "Could not load suggestions. Please try again." });
          }
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          {outfitQuestions.map(({ key, label, options }) => (
            <label className="min-w-0 text-sm font-medium" key={key}>{label}
              <select name={key} className="mt-1 block min-h-11 w-full rounded border bg-white px-3" required defaultValue="">
                <option value="" disabled>Choose an option</option>
                {options.map((value) => <option key={value} value={value}>
                  {key === "budget" ? formatCurrency(Number(value)) : value}
                </option>)}
              </select>
            </label>
          ))}
        </div>
        <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-brand px-5 text-white disabled:opacity-60">
          {pending ? "Finding matches…" : "Find jewellery matches"}
        </button>
      </form>
      <div aria-live="polite">
        {result && ("error" in result ? <p className="text-red-700">{result.error}</p> : (
          <section className="space-y-2 rounded border p-4">
            <h2 className="font-serif text-xl text-brand">{result.finish} suggestions</h2>
            {result.products.length ? (
              <ul className="divide-y">
                {result.products.map((product) => (
                  <li key={product.url} className="flex flex-wrap justify-between gap-2 py-2">
                    <Link href={product.url} className="font-medium text-brand underline">{product.name}</Link>
                    <span>{formatCurrency(product.price)}</span>
                  </li>
                ))}
              </ul>
            ) : <p>No available pieces match these choices. Try a different finish, occasion or budget.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
