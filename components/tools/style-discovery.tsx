"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { recommendStyle } from "@/actions/tools/recommend-style";
import { sendStorefrontEvent } from "@/lib/analytics/storefront";
import { faceShapeGuide, styleQuizQuestions, styleQuizSchema } from "@/lib/tools/style-quiz";
import { formatCurrency } from "@/lib/utils";

const inputClass = "mt-1.5 min-h-11 w-full rounded-xl border border-border bg-white px-3";

export function FaceShapeFinder() {
  const [selection, choose] = useState<(typeof faceShapeGuide)[number]>(faceShapeGuide[0]);
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 font-medium">Which shape best describes your face?</legend>
        <div className="flex flex-wrap gap-2">
          {faceShapeGuide.map((shape) => (
            <button type="button" key={shape.name} aria-pressed={shape.name === selection.name}
              className="min-h-11 rounded-full border px-4 text-sm aria-pressed:bg-brand aria-pressed:text-white"
              onClick={() => {
                choose(shape);
                sendStorefrontEvent("use_jewellery_tool", { tool_name: "face-shape-jewellery-finder" });
              }}>
              {shape.name}
            </button>
          ))}
        </div>
      </fieldset>
      <div aria-live="polite" className="space-y-2 rounded-xl border p-4">
        <h2 className="font-serif text-xl text-brand">{selection.style}</h2>
        <p>{selection.tip}</p>
        <Link className="inline-block font-medium text-brand underline" href={`/products?item=${selection.item}`}>
          Browse {selection.item}
        </Link>
      </div>
    </div>
  );
}

type QuizResult = Awaited<ReturnType<typeof recommendStyle>>;

export function JewelleryStyleQuiz() {
  const [result, setResult] = useState<QuizResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-5">
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const parsed = styleQuizSchema.safeParse(Object.fromEntries(formData));
        if (!parsed.success) {
          setResult({ error: "Choose an answer for each question." });
          return;
        }
        start(async () => {
          try {
            const next = await recommendStyle(parsed.data);
            setResult(next);
            if (!("error" in next)) sendStorefrontEvent("use_jewellery_tool", { tool_name: "jewellery-style-quiz" });
          } catch {
            setResult({ error: "We could not load recommendations. Please try again." });
          }
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          {styleQuizQuestions.map(({ key, label, options }) => (
            <label className="block text-sm font-medium" key={key}>{label}
              <select name={key} className={inputClass} required defaultValue="">
                <option value="" disabled>Select an option</option>
                {options.map((choice) => <option key={choice} value={choice}>
                  {key === "budget" ? formatCurrency(Number(choice)) : choice}
                </option>)}
              </select>
            </label>
          ))}
        </div>
        <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-brand px-5 text-white disabled:opacity-60">
          {pending ? "Finding jewellery…" : "See your style profile"}
        </button>
      </form>
      <div aria-live="polite">
        {result && "error" in result && result.error ? <p className="text-red-700">{result.error}</p> : null}
        {result?.profile ? (
          <section className="space-y-3 rounded-xl border p-4">
            <h2 className="font-serif text-xl text-brand">{result.profile.name}</h2>
            <p>{result.profile.description}</p>
            {result.products.length ? (
              <ul className="divide-y">
                {result.products.map((product) => (
                  <li key={product.url} className="flex flex-wrap justify-between gap-2 py-2">
                    <Link className="text-brand underline" href={product.url}>{product.name}</Link>
                    <span>{formatCurrency(product.price)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted-foreground">No available pieces meet these selections. Try another colour, material or budget.</p>}
          </section>
        ) : null}
      </div>
    </div>
  );
}
