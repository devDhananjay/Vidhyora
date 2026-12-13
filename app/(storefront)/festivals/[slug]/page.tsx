import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeasonalCollections } from "@/lib/catalog/get-seasonal";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import { merchantVariantUrl } from "@/lib/merchant/variant-url";
import { formatCurrency } from "@/lib/utils";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { generateItemListStructuredData } from "@/lib/structured-data";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

async function collection(params: Props["params"]) {
  const { slug } = await params;
  const found = (await getSeasonalCollections()).find((entry) => entry.data.slug === slug);
  if (!found) notFound();
  return found;
}

export async function generateMetadata({ params }: Props) {
  const { data } = await collection(params);
  return publicPageMetadata({ title: data.title, description: data.description, path: `/festivals/${data.slug}`, image: data.banner });
}

export default async function FestivalPage({ params }: Props) {
  const { data, products, live } = await collection(params);
  const path = `/festivals/${data.slug}`;
  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-10">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(generateItemListStructuredData({
      name: data.title, description: data.description, url: path,
      items: products.map((product) => ({ name: product.name, url: merchantVariantUrl(product.slug), image: product.thumbnail })),
    })) }} />
    <nav aria-label="Breadcrumb"><Link className="underline" href="/festivals">Festival jewellery</Link> / {data.title}</nav>
    <h1 className="font-serif text-3xl text-brand">{data.title}</h1>
    <p>{data.description}</p>
    {live && data.banner ? <div className="relative aspect-[3/1] overflow-hidden rounded-xl">
      <Image src={data.banner} alt={data.title} fill sizes="(max-width: 1024px) 100vw, 960px" className="object-cover" />
    </div> : null}
    {live ? <Link className="underline" href="/offers">See current offers</Link> : null}
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {products.map((product) => <li key={product.slug} className="rounded-xl border p-3">
        <Link href={merchantVariantUrl(product.slug, product.variants[0].sku)} className="block space-y-2">
          {product.thumbnail ? <div className="relative aspect-square overflow-hidden rounded">
            <Image src={product.thumbnail} alt={product.name} fill sizes="(max-width: 768px) 50vw, 235px" className="object-cover" />
          </div> : null}
          <h2 className="font-medium text-brand">{product.name}</h2>
          <p>{formatCurrency(Number(product.variants[0].price))}</p>
        </Link>
      </li>)}
    </ul>
  </main>;
}
