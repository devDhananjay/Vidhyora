export type CampaignWindow = {
  couponCode: string | null;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
};

/** An unscheduled coupon keeps its own dates. Linked coupons require a live window. */
export function scheduledCouponExpiry(
  windows: CampaignWindow[],
  couponCode: string,
  now: Date,
): Date | null | undefined {
  const linked = windows.filter((window) => window.couponCode?.trim().toUpperCase() === couponCode);
  if (!linked.length) return undefined;
  let expiry: Date | null = null;
  for (const window of linked) {
    if (!window.isActive || window.startsAt > now || window.endsAt <= now) continue;
    if (!expiry || window.endsAt > expiry) expiry = window.endsAt;
  }
  return expiry;
}

export function parseCampaignTime(value: string): Date | null {
  const isLocal = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
  if (!isLocal && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(isLocal ? `${value}:00+05:30` : value);
  if (!Number.isFinite(date.getTime())) return null;
  if (isLocal && new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 16) !== value) {
    return null;
  }
  return date;
}
