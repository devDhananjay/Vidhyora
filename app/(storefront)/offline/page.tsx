import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = {
  title: "Offline | VIDYORA",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center bg-[#faf8f6] px-4 py-16 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-[#f6ebe8] text-[#8b2e2e]">
        <WifiOff className="size-8" />
      </div>
      <h1 className="mt-5 font-serif text-3xl text-[#2b1a16]">
        You&apos;re Currently Offline
      </h1>
      <p className="mt-2 max-w-md text-sm text-neutral-600">
        Please check your mobile data or Wi-Fi connection and try again to view live
        Vidyora collections, prices, and stock.
      </p>
      <Link
        href="/"
        className="mt-6 rounded-full bg-[#8b2e2e] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#702222]"
      >
        Retry Connection
      </Link>
    </div>
  );
}
