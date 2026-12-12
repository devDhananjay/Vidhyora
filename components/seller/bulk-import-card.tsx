"use client";

import { useState, useTransition } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import {
  bulkImportSellerProducts,
  type BulkImportSummary,
} from "@/actions/seller/bulk-import";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

const SAMPLE_CSV = `name,brand,categorySlug,price,sku,stock,shortDescription
"Classic Gold Finish Studs","Vidyora Partner","earrings",499,"VID-BULK-001",25,"Anti-tarnish 316L stainless steel everyday studs"`;

export function BulkImportCard() {
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [summary, setSummary] = useState<BulkImportSummary | null>(null);
  const [pending, startTransition] = useTransition();

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      void appAlert("CSV file must be under 2 MB.", { variant: "error" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ""));
    reader.readAsText(file);
  }

  function handleSubmit() {
    startTransition(async () => {
      const res = await bulkImportSellerProducts(csvText);
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setSummary(res.data);
    });
  }

  return (
    <div className="space-y-5 rounded-2xl border bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <FileSpreadsheet className="size-5 text-[#8b2e2e]" />
            Bulk CSV Product Importer
          </h2>
          <p className="text-xs text-muted-foreground">
            Upload up to 100 rows. Products enter <strong>Pending Approval</strong> safely
            and remain non-public until Admin review and media upload.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-neutral-50">
          <Upload className="size-3.5" />
          Load CSV File
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            className="hidden"
          />
        </label>
      </div>

      <textarea
        rows={8}
        value={csvText}
        onChange={(e) => setCsvText(e.target.value)}
        className="w-full rounded-xl border bg-neutral-50 p-3 font-mono text-xs"
      />

      <Button type="button" disabled={pending} onClick={handleSubmit}>
        {pending ? "Importing..." : "Import Products Batch"}
      </Button>

      {summary ? (
        <div className="rounded-xl border border-neutral-200 bg-[#faf8f6] p-4 text-xs">
          <p className="font-semibold text-[#2b1a16]">
            Created: {summary.createdCount} · Skipped: {summary.skippedCount}
          </p>
          {summary.errors.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-red-700">
              {summary.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
