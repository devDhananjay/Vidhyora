export function siteIndexingEnabled() {
  return process.env.NODE_ENV === "production" && process.env.SITE_INDEXING !== "disabled";
}

export const PRIVATE_ROUTE_PREFIXES = [
  "/admin", "/seller", "/account", "/orders", "/checkout", "/order-confirmed",
  "/cart", "/wishlist", "/w", "/auth", "/login", "/register", "/forgot-password",
  "/reset-password", "/verify-email", "/offline",
] as const;
