type PriceLine = {
  id: string;
  lineKey?: string;
  savedForLater?: boolean;
  bundlePercent?: unknown;
  bundleSize?: number | null;
  quantity: number;
  customization?: { extraPrice: unknown } | null;
  variant: { price: unknown };
};

export function bundleDiscountPaise(subtotalPaise: number, percent: number) {
  return Math.round(subtotalPaise * Math.round(percent * 100) / 10_000);
}

export function cartUnitPrices(items: readonly PriceLine[]) {
  const prices = new Map<string, number>();
  const bundleGroups = new Map<string, PriceLine[]>();

  for (const item of items) {
    prices.set(item.id, Math.round((Number(item.variant.price) + Number(item.customization?.extraPrice ?? 0)) * 100));
    if (item.savedForLater || !item.lineKey?.startsWith("bundle:")) continue;
    const bundle = bundleGroups.get(item.lineKey) ?? [];
    bundle.push(item);
    bundleGroups.set(item.lineKey, bundle);
  }

  for (const bundle of bundleGroups.values()) {
    const percent = Number(bundle[0].bundlePercent);
    if (percent <= 0 || bundle.length !== bundle[0].bundleSize ||
        bundle.some((item) => item.quantity !== 1)) continue;
    // Stable order and cumulative rounding allocate exactly the displayed set discount.
    bundle.sort((a, b) => a.id.localeCompare(b.id));
    let gross = 0;
    let discount = 0;
    for (const item of bundle) {
      const price = prices.get(item.id)!;
      gross += price;
      const nextDiscount = bundleDiscountPaise(gross, percent);
      prices.set(item.id, price - (nextDiscount - discount));
      discount = nextDiscount;
    }
  }

  return prices;
}

export function pricedCartLines<T extends PriceLine>(items: readonly T[]) {
  const prices = cartUnitPrices(items);
  return items.map((item) => ({
    ...item,
    variant: { ...item.variant, price: prices.get(item.id)! / 100 },
  }));
}

export function cartLineSubtotal(items: readonly PriceLine[]) {
  const prices = cartUnitPrices(items);
  return items.reduce((sum, item) =>
    item.savedForLater ? sum : sum + prices.get(item.id)! * item.quantity, 0) / 100;
}
