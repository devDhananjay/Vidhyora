import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, Sparkles } from "lucide-react";
import { JEWELLERY_TOOLS } from "@/lib/tools/jewellery-tools";

export const metadata: Metadata = publicPageMetadata({
  title: "Vidyora Jewellery Studio — Free Size, Care & Gold Tools",
  description: "Use free Indian Ring Size Calculator, Bangle Size Finder, Necklace Length Visualizer, Gold Price Calculator, Wedding Budget Planner, Birthstone Finder and Jewellery Care guides.",
  path: "/tools",
});

export default function JewelleryToolsHubPage() {
  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-6xl px-4 py-10 md:px-8 md:py-14">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6ebe8] px-3 py-1 text-[11px] font-semibold tracking-wider text-[#8b2e2e] uppercase">
          <Sparkles className="size-3.5" />
          Vidyora Jewellery Studio
        </span>
        <h1 className="mt-3 font-serif text-3xl text-[#2b1a16] md:text-4xl">
          Free Jewellery Calculators &amp; Guides
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-600">
          Practical sizing conversions, necklace length visualizers, transparent gold
          calculators and anti-tarnish care assistants crafted for Indian shoppers.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {JEWELLERY_TOOLS.map((tool) => (
            <Link
              key={tool.slug}
              href={`/tools/${tool.slug}`}
              className="group flex flex-col justify-between rounded-2xl border border-[#e5d9cc] bg-white p-5 transition hover:border-[#8b2e2e]/50 hover:shadow-md"
            >
              <div>
                <div className="flex size-10 items-center justify-center rounded-xl bg-[#f6ebe8] text-[#8b2e2e]">
                  <Calculator className="size-5" />
                </div>
                <h2 className="mt-4 font-serif text-lg font-medium text-[#2b1a16] group-hover:text-[#8b2e2e]">
                  {tool.shortTitle}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                  {tool.description}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#8b2e2e]">
                Open Tool
                <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
