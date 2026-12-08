export const APP_NAME = "VIDYORA";
/** Storefront display lockup used on banners / hero. */
export const BRAND_DISPLAY_NAME = "Vidyora by Vidushi";
export const APP_TAGLINE = "Beyond Ornaments";
export const APP_DESCRIPTION =
  "Vidyora by Vidushi — anti tarnish 316L stainless steel fashion jewellery for everyday wear. Shop gold-finish necklaces, rings, earrings & bracelets online across India.";
/**
 * Google / search-engine display name only.
 * UI, logos, and on-site copy keep APP_NAME ("VIDYORA").
 */
export const SEO_BRAND_NAME =
  "Vidyora by Vidushi - Beyond Ornaments & Modern Everyday Luxury Jewels";
export const BRAND_LOGO_SRC = "/brand/vidyora-logo.png";
/** Default Open Graph / Twitter share image (1200×630) */
export const BRAND_OG_IMAGE_SRC = "/brand/vidyora-og.png";
/** Default seal / watermark asset */
export const BRAND_MONOGRAM_SRC = "/brand/vidyora-watermark.png";
/** Clean V mark for page loader (transparent) */
export const BRAND_LOADER_ICON_SRC = "/brand/vidyora-monogram-clear.png";
export const BRAND_FAVICON_SRC = "/favicon.ico";

export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_COUNTRY = "IN";
export const DEFAULT_LOCALE = "en-IN";

export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 24,
  MAX_PAGE_SIZE: 100,
} as const;

export const UPLOAD = {
  MAX_FILE_SIZE: 5 * 1024 * 1024, // 5MB
  ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp"] as const,
  MAX_IMAGES_PER_PRODUCT: 10,
} as const;

export const ROUTES = {
  home: "/",
  products: "/products",
  cart: "/cart",
  checkout: "/checkout",
  orders: "/orders",
  account: "/account",
  wishlist: "/wishlist",
  search: "/search",
  storeLocator: "/store-locator",
  help: "/help",
  shipping: "/shipping",
  returns: "/returns",
  contact: "/contact",
  privacy: "/privacy-policy",
  privacyPolicy: "/privacy-policy",
  termsAndConditions: "/terms-and-conditions",
  paymentOptions: "/payment-options",
  blog: "/blog",
  offers: "/offers",
  partner: "/partner",
  seller: {
    root: "/seller",
    products: "/seller/products",
    orders: "/seller/orders",
  },
  admin: {
    root: "/admin",
    sellers: "/admin/sellers",
    products: "/admin/products",
    categories: "/admin/categories",
    stores: "/admin/stores",
    help: "/admin/help",
  },
  auth: {
    login: "/login",
    register: "/register",
    sellerRegister: "/seller/register",
  },
} as const;

export const ORDER_STATUS_LABELS: Record<string, string> = {
  ORDERED: "Ordered",
  CONFIRMED: "Confirmed",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  RETURN_REQUESTED: "Return Requested",
  RETURN_APPROVED: "Return Approved",
  RETURNED: "Returned",
  REFUNDED: "Refunded",
};

export const PRODUCT_APPROVAL_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending Approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  SUSPENDED: "Suspended",
};
