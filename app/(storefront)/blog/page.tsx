import { magazineFilter, magazineUrl } from "@/lib/content/blog-publication";
import { publicPageMetadata } from "@/lib/seo/page-metadata";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getBlogPosts } from "@/lib/content/get-blog-posts";

const metadataDefaults = publicPageMetadata({
  title: "Magazine",
  description: "Guides on gold, diamonds, gifting and jewellery care from VIDYORA.",
  path: "/blog",
});

type MagazineQuery = { q?: string | string[]; category?: string | string[] };
type MagazineProps = { searchParams: Promise<MagazineQuery> };

export async function generateMetadata({ searchParams }: MagazineProps): Promise<Metadata> {
  const query = await searchParams;
  return {
    ...metadataDefaults,
    ...(query.q || query.category ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function BlogPage({ searchParams }: MagazineProps) {
  const [posts, query] = await Promise.all([getBlogPosts(), searchParams]);
  const category = typeof query.category === "string" ? query.category.trim().slice(0, 80) : "";
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const categories = [...new Set(posts.map((post) => post.category))].sort();
  const [featured, ...rest] = magazineFilter(posts, search, category);

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-6xl px-4 py-14 md:px-6">
        <p className="text-xs tracking-[0.2em] text-[#8b2e2e] uppercase">
          Journal
        </p>
        <h1 className="mt-3 font-serif text-3xl text-brand sm:text-4xl md:text-5xl">
          VIDYORA Magazine
        </h1>
        <p className="mt-4 max-w-2xl text-neutral-600">
          Jewellery styling, buying guides and care advice for everyday wear and special occasions.
        </p>

        <form action="/blog" method="get" className="mt-6 flex flex-wrap items-end gap-2">
          <label className="text-sm font-medium">
            Search the magazine
            <input name="q" type="search" maxLength={100} defaultValue={search}
              className="mt-1 block min-h-11 w-64 max-w-full rounded-md border bg-white px-3" />
          </label>
          {category ? <input name="category" type="hidden" value={category} /> : null}
          <button type="submit" className="min-h-11 rounded-md bg-brand px-4 text-sm text-white">Search</button>
        </form>
        {categories.length ? (
          <nav aria-label="Article categories" className="mt-4 flex flex-wrap gap-2">
            {["", ...categories].map((topic) => (
              <Link key={topic} href={magazineUrl(topic, search || "")}
                aria-current={topic === category ? "page" : undefined}
                className="inline-flex min-h-11 items-center rounded-full border px-4 text-sm aria-[current=page]:bg-brand aria-[current=page]:text-white">
                {topic || "All articles"}
              </Link>
            ))}
          </nav>
        ) : null}
        {!featured ? <p className="mt-8">No articles match this search.</p> : null}

        {featured ? (
          <Link
            href={`/blog/${featured.slug}`}
            className="group mt-10 grid overflow-hidden rounded-2xl border border-neutral-100 bg-white md:grid-cols-2"
          >
            <div className="relative min-h-[280px]">
              <Image
                src={featured.image}
                alt={featured.title}
                fill
                className="object-cover transition duration-700 group-hover:scale-[1.03]"
                sizes="(max-width: 768px) 100vw, 50vw"
                priority
              />
            </div>
            <div className="flex flex-col justify-center p-8 md:p-10">
              <p className="text-xs tracking-[0.18em] text-[#8b2e2e] uppercase">
                {featured.category} · {featured.readMinutes} min read
              </p>
              <h2 className="mt-3 font-serif text-3xl text-brand">
                {featured.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-neutral-600">
                {featured.excerpt}
              </p>
              <span className="mt-6 text-sm text-[#8b2e2e]">Read article →</span>
            </div>
          </Link>
        ) : null}

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {rest.map((post) => (
            <Link
              key={post.slug}
              href={`/blog/${post.slug}`}
              className="group overflow-hidden rounded-2xl border border-neutral-100 bg-white"
            >
              <div className="relative aspect-[16/9]">
                <Image
                  src={post.image}
                  alt={post.title}
                  fill
                  className="object-cover transition duration-700 group-hover:scale-105"
                  sizes="(max-width: 768px) 100vw, 50vw"
                />
              </div>
              <div className="p-6">
                <p className="text-xs tracking-[0.18em] text-[#8b2e2e] uppercase">
                  {post.category} · {post.date}
                </p>
                <h2 className="mt-2 font-serif text-2xl text-brand">
                  {post.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-neutral-600">
                  {post.excerpt}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
