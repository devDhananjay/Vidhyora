import Link from "next/link";
import { getSeasonalCollections } from "@/lib/catalog/get-seasonal";
import { publicPageMetadata } from "@/lib/seo/page-metadata";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const collections = await getSeasonalCollections();
  return {
    ...publicPageMetadata({ path: "/festivals", title: "Festival Jewellery Collections", description: "Explore jewellery curated for Indian festivals, gifting and wedding season." }),
    ...(collections.length ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function Festivals() {
  const collections = await getSeasonalCollections();
  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-10">
    <h1 className="font-serif text-3xl text-brand">Festival jewellery</h1>
    {collections.length ? <ul className="grid gap-3 sm:grid-cols-2">
      {collections.map(({ data }) => <li key={data.slug} className="space-y-2 rounded-xl border p-4">
        <Link className="text-xl text-brand underline" href={`/festivals/${data.slug}`}>{data.title}</Link>
        <p>{data.description}</p>
      </li>)}
    </ul> : <p>Seasonal edits will appear as they become available. <Link className="underline" href="/products">Browse jewellery</Link></p>}
  </main>;
}
