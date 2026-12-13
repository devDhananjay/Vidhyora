import Link from "next/link";
import { requireAdmin } from "@/lib/auth-helpers";
import { merchantCatalogue, merchantFeedEnabled } from "@/lib/merchant/catalogue";

export default async function MerchantDiagnosticsPage() {
  await requireAdmin();
  const issues: Array<{ id: string; name: string; sku?: string; reason: string }> = [];
  let eligible = 0;
  let issueCount = 0;
  for await (const row of merchantCatalogue()) {
    eligible += row.items.length;
    for (const issue of row.issues) {
      issueCount++;
      if (issues.length < 100) issues.push({ ...row.product, ...issue });
    }
  }
  return (
    <main className="space-y-4">
      <h1 className="font-serif text-3xl text-brand">Merchant catalogue</h1>
      <p>{eligible} eligible offers · {issueCount} validation issues</p>
      {merchantFeedEnabled() ? (
        <a className="text-brand underline" href="/merchant-feed.xml">Download XML feed</a>
      ) : (
        <p className="text-muted-foreground">Public feed is disabled. Set GOOGLE_MERCHANT_FEED_ENABLED=true on the intended environment to publish it.</p>
      )}
      {issues.length ? (
        <ul className="divide-y rounded border">
          {issues.map(({ id, name, sku, reason }, i) => (
            <li key={`${id}-${i}`} className="p-3">
              <Link className="font-medium text-brand underline" href={`/admin/products/${id}`}>{name}</Link>
              {sku ? <span className="ml-2 text-xs">{sku}</span> : null}
              <p className="text-sm text-muted-foreground">{reason}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {issueCount > issues.length ? <p>Showing the first {issues.length} issues.</p> : null}
    </main>
  );
}
