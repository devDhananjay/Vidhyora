import type { BlogPost } from "./blog-posts";

export function isPublicBlogPost(post: BlogPost, now = Date.now()) {
  if (post.status === undefined || post.status === "published") return true;
  if (post.status !== "scheduled") return false;
  const release = Date.parse(post.publishAt ?? "");
  return Number.isFinite(release) && release <= now;
}

export function magazineFilter(posts: BlogPost[], search: string, category: string) {
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return posts.filter((post) => {
    if (category && post.category !== category) return false;
    const searchable = [post.title, post.excerpt, post.category, post.author, ...post.paragraphs].join(" ").toLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

export function magazineUrl(category: string, search = "") {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (search) params.set("q", search);
  return `/blog${params.size ? `?${params}` : ""}`;
}

export function articlePublishedAt(post: BlogPost) {
  const date = Date.parse(post.status === "scheduled" ? post.publishAt ?? "" : post.date);
  return Number.isFinite(date) ? new Date(date).toISOString() : undefined;
}
