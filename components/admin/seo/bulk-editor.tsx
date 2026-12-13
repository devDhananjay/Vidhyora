"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyProductSeo, previewProductSeo, restoreProductSeo } from "@/actions/admin/seo-metadata";
import type { MetadataSnapshotRow } from "@/lib/seo/bulk-metadata";

export function BulkSeoEditor({ history }: {
  history: Array<{ id: string; createdAt: string; restored: boolean }>;
}) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<MetadataSnapshotRow[]>([]);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <section className="space-y-4 rounded-lg border p-4">
      <h2 className="text-xl font-semibold">Bulk product metadata</h2>
      <p className="text-sm">Paste up to 40 rows with the header <code>slug TAB title TAB description</code>.
        Leave a field blank to keep it, or enter <code>[clear]</code> to remove the override.</p>
      <textarea aria-label="Product metadata TSV" rows={5} value={text} maxLength={30000}
        className="w-full rounded border p-2 font-mono text-sm"
        onChange={(event) => { setText(event.target.value); setRows([]); setMessage(""); }}
        placeholder={"slug\ttitle\tdescription\nexample-product\tProduct title\tDescription"} />
      <button className="min-h-11 rounded border px-4" disabled={pending || !text.trim()} type="button" onClick={() => start(async () => {
        try {
          const result = await previewProductSeo(text);
          if (!result.rows) { setRows([]); setMessage(result.error); return; }
          setMessage(""); setRows(result.rows);
        } catch { setMessage("Could not preview the batch."); }
      })}>Preview changes</button>
      {rows.length > 0 ? (
        <div className="space-y-3">
          <ul className="divide-y rounded border">
            {rows.map((row) => (
              <li key={row.id} className="space-y-1 p-3 text-sm">
                <p className="font-medium">{row.slug}</p>
                <p>Before: {row.before.metaTitle || "(automatic title)"} · {row.before.metaDescription || "(automatic description)"}</p>
                <p>After: {row.after.metaTitle || "(automatic title)"} · {row.after.metaDescription || "(automatic description)"}</p>
              </li>
            ))}
          </ul>
          <button type="button" className="min-h-11 rounded bg-brand px-4 text-white" disabled={pending}
            onClick={() => start(async () => {
              try {
                const result = await applyProductSeo(rows);
                if (result.error) { setMessage(result.error); return; }
                setRows([]); setText(""); setMessage(`Updated ${result.count} products.`);
                router.refresh();
              } catch { setMessage("Could not apply metadata."); }
            })}>Confirm and apply</button>
        </div>
      ) : null}
      <p role="status" className="text-sm">{message}</p>
      {history.length ? (
        <details>
          <summary className="cursor-pointer font-medium">Recent metadata changes</summary>
          <ul className="divide-y text-sm">
            {history.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</time>
                {entry.restored ? <span>Restored</span> : (
                  <button type="button" disabled={pending} className="min-h-11 underline"
                    onClick={() => {
                      if (!window.confirm("Restore the metadata saved before this batch?")) return;
                      start(async () => {
                        try {
                          const result = await restoreProductSeo(entry.id);
                          if (result.error) { setMessage(result.error); return; }
                          setMessage(`Restored ${result.count} products.`);
                          router.refresh();
                        } catch { setMessage("Could not restore the batch."); }
                      });
                    }}>Restore batch</button>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
