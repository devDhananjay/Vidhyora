type EventName = "page_view" | "view_item" | "add_to_cart" | "begin_checkout" | "purchase" | "use_jewellery_tool";

type AnalyticsItem = { item_id: string; item_name?: string; price?: number; quantity?: number };

type EventPayload = {
  items?: AnalyticsItem[];
  value?: number;
  currency?: "INR";
  transaction_id?: string;
  tool_name?: string;
};

export const analyticsPreferenceKey = "vidyora.analytics";
export const analyticsSettingsEvent = "vidyora:analytics-settings";
export const analyticsReadyEvent = "vidyora:analytics-ready";

export function storefrontAnalyticsConfig() {
  const tagManager = process.env.NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID?.trim() ?? "";
  const measurement = (process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID || process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID)?.trim() ?? "";
  if (/^GTM-[A-Z0-9]+$/.test(tagManager)) return { id: tagManager, type: "gtm" as const };
  if (/^G-[A-Z0-9]+$/.test(measurement)) return { id: measurement, type: "ga4" as const };
}

export function safeAnalyticsPath(path: string) {
  if (/^\/(products|categories|collections|tools|blog)\/[\w%-]+\/?$/.test(path)) return path;
  if (
    /^\/(|products|search|cart|checkout|tools|blog|offers|gift-finder|ai-stylist|virtual-try-on|visual-search|bridal-studio|looks|jewellery-combo|video-consultation|compare|wishlist|reels|community)\/?$/.test(
      path,
    )
  ) {
    return path;
  }
}

type AnalyticsWindow = Window & { dataLayer?: unknown[] };

function layer() {
  const browser = window as AnalyticsWindow;
  return (browser.dataLayer ??= []);
}

const googleTag: (...parameters: unknown[]) => void = function () {
  // Use the documented gtag queue format.
  // eslint-disable-next-line prefer-rest-params
  layer().push(arguments);
};

let installed = false;
let granted = false;
let lastPage = "";

export function applyAnalyticsConsent(allowed: boolean) {
  const config = storefrontAnalyticsConfig();
  if (!config) return;
  if (!installed && !allowed) return;
  const storage = (choice: "granted" | "denied") => ({
    analytics_storage: choice,
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });

  if (!installed) {
    googleTag("consent", "default", storage("denied"));
    googleTag("consent", "update", storage("granted"));
    if (config.type === "ga4") {
      googleTag("js", new Date());
      googleTag("config", config.id, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      });
    } else {
      layer().push({ "gtm.start": Date.now(), event: "gtm.js" });
    }
    const script = document.createElement("script");
    script.async = true;
    const endpoint = config.type === "gtm" ? "gtm.js" : "gtag/js";
    script.src = `https://www.googletagmanager.com/${endpoint}?id=${config.id}`;
    document.head.append(script);
    installed = true;
  } else if (allowed !== granted) {
    googleTag("consent", "update", storage(allowed ? "granted" : "denied"));
  }
  granted = allowed;
  if (!allowed) lastPage = "";
}

const purchases = new Set<string>();

export function sendStorefrontEvent(name: EventName, payload: EventPayload = {}) {
  if (typeof window === "undefined" || !granted) return false;
  const page = safeAnalyticsPath(window.location.pathname);
  if (!page) return false;
  if (name === "page_view") {
    if (page === lastPage) return false;
    lastPage = page;
  }
  if (name === "purchase") {
    const id = payload.transaction_id;
    if (!id || purchases.has(id)) return false;
    const key = `vidyora.measured.${id}`;
    try {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, "1");
    } catch {
      // An in-memory guard still prevents repeated callbacks in this tab.
    }
    purchases.add(id);
  }
  const pageData = { page_location: `${window.location.origin}${page}`, page_referrer: "" };
  if (storefrontAnalyticsConfig()?.type === "gtm") {
    layer().push({ ecommerce: null });
    layer().push({ event: name, ...pageData, ecommerce: payload });
  } else {
    googleTag("event", name, { ...pageData, ...payload });
  }
  return true;
}
