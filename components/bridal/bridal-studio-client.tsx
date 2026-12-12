"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Calendar, Check, Crown, Heart, Plus, Share2, ShoppingBag } from "lucide-react";
import {
  bookBridalConsultation,
  saveBridalProfile,
  toggleBridalEventProduct,
  type BridalStudioView,
} from "@/actions/bridal/bridal-studio";
import { addStylistBundleToCart } from "@/actions/stylist/stylist-actions";
import { openCartDrawer } from "@/lib/cart/open-cart-drawer";
import { showActionToast } from "@/components/shared/action-toast";
import { appAlert } from "@/components/shared/app-dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

const REGIONS = [
  "Punjabi Bridal",
  "Bengali Bridal",
  "South Indian Bridal",
  "Rajasthani Royal",
  "Maharashtrian Bridal",
  "Gujarati Bridal",
  "Modern Minimal Bride",
];

export function BridalStudioClient({
  initial,
  isSignedIn,
}: {
  initial: BridalStudioView;
  isSignedIn: boolean;
}) {
  const [data, setData] = useState<BridalStudioView>(initial);
  const [brideName, setBrideName] = useState(initial.profile?.brideName || "");
  const [partnerName, setPartnerName] = useState(initial.profile?.partnerName || "");
  const [weddingDate, setWeddingDate] = useState(initial.profile?.weddingDate || "");
  const [region, setRegion] = useState(initial.profile?.region || REGIONS[0]);
  const [totalBudget, setTotalBudget] = useState(
    initial.profile?.totalBudget || 50000,
  );
  const [activeRegionFilter, setActiveRegionFilter] = useState<string>("All");
  const [selectedEventId, setSelectedEventId] = useState<string>(
    initial.events[0]?.id || "",
  );

  // Consultation booking state
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cDate, setCDate] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [pending, startTransition] = useTransition();

  const daysUntilWedding = data.profile?.weddingDate
    ? Math.max(
        0,
        Math.ceil(
          (new Date(data.profile.weddingDate).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24),
        ),
      )
    : null;

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveBridalProfile({
        brideName,
        partnerName: partnerName || undefined,
        weddingDate: weddingDate || undefined,
        region,
        totalBudget,
      });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      await appAlert("Bridal Studio profile & wedding events updated.", {
        variant: "success",
      });
      window.location.reload();
    });
  }

  function handleToggleProduct(eventId: string, productId: string) {
    startTransition(async () => {
      const res = await toggleBridalEventProduct({ eventId, productId });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setData((prev) => ({
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, productIds: res.data.productIds } : ev,
        ),
      }));
    });
  }

  function handleAddEventToCart(productIds: string[]) {
    const items = productIds
      .map((id) => data.catalogue.find((p) => p.id === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .map((p) => ({ productId: p.id, variantId: p.variantId }));
    if (items.length === 0) return;

    startTransition(async () => {
      const res = await addStylistBundleToCart(items);
      if (res.success) {
        openCartDrawer();
        showActionToast({
          message: `Added ${res.data.addedCount} bridal event pieces`,
          href: "/cart",
          linkLabel: "View bag →",
        });
      } else {
        await appAlert(res.error, { variant: "error" });
      }
    });
  }

  async function handleShareBoard() {
    if (!data.profile) return;
    const url = `${window.location.origin}/bridal-studio?share=${data.profile.shareCode}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      showActionToast({
        message: "Family moodboard share link copied",
        href: url,
        linkLabel: "Open",
      });
    }
  }

  function handleConsultation(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await bookBridalConsultation({
        name: cName,
        email: cEmail,
        phone: cPhone,
        preferredDate: cDate,
        notes: cNotes || undefined,
        profileId: data.profile?.id,
      });
      if (!res.success) {
        await appAlert(res.error, { variant: "error" });
        return;
      }
      setCName("");
      setCEmail("");
      setCPhone("");
      setCDate("");
      setCNotes("");
      await appAlert(
        "Bridal consultation request received! A Vidyora specialist will confirm shortly.",
        { variant: "success" },
      );
    });
  }

  const activeEvent =
    data.events.find((ev) => ev.id === selectedEventId) || data.events[0] || null;

  const filteredCatalogue =
    activeRegionFilter === "All"
      ? data.catalogue
      : data.catalogue.filter((p) =>
          `${p.name} ${p.categoryName}`
            .toLowerCase()
            .includes(activeRegionFilter.split(" ")[0].toLowerCase()),
        );
  const visibleCatalogue =
    filteredCatalogue.length > 0 ? filteredCatalogue : data.catalogue;

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 md:px-8 md:py-12">
      {/* Hero Banner */}
      <div className="rounded-3xl border border-[#e5d9cc] bg-gradient-to-r from-[#3b0f14] to-[#6d1f26] p-7 text-white md:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wider uppercase">
              <Crown className="size-3.5" />
              Vidyora Bridal Studio
            </span>
            <h1 className="mt-3 font-serif text-3xl md:text-4xl">
              {data.profile
                ? `${data.profile.brideName}'s Wedding Jewellery Planner`
                : "Plan Every Wedding Event & Trousseau Look"}
            </h1>
            <p className="mt-2 text-sm text-white/85">
              Organize Haldi, Mehendi, Sangeet, Engagement, Pheras &amp; Reception shortlists,
              track budgets per ceremony, and share collaborative family moodboards.
            </p>
          </div>
          {daysUntilWedding !== null ? (
            <div className="rounded-2xl bg-white/15 px-6 py-4 text-center backdrop-blur-sm">
              <p className="font-serif text-3xl font-semibold">{daysUntilWedding}</p>
              <p className="text-xs tracking-wider text-white/80 uppercase">
                Days to Wedding
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {/* Wedding Profile Setup / Update */}
      {isSignedIn && data.isOwner ? (
        <form
          onSubmit={handleSaveProfile}
          className="grid gap-4 rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Bride Name *
            </label>
            <input
              type="text"
              required
              value={brideName}
              onChange={(e) => setBrideName(e.target.value)}
              placeholder="e.g. Ananya"
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Partner Name
            </label>
            <input
              type="text"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              placeholder="Optional"
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Wedding Date
            </label>
            <input
              type="date"
              value={weddingDate}
              onChange={(e) => setWeddingDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Regional Trousseau
            </label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-600 uppercase">
              Total Budget (₹)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1000}
                step={1000}
                value={totalBudget}
                onChange={(e) => setTotalBudget(Number(e.target.value) || 10000)}
                className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm"
              />
              <Button type="submit" disabled={pending} className="shrink-0 bg-[#8b2e2e] text-white">
                Save
              </Button>
            </div>
          </div>
        </form>
      ) : !isSignedIn ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5d9cc] bg-white p-5">
          <p className="text-sm text-neutral-700">
            Sign in to save your wedding date, ceremony budgets, and shareable family moodboards.
          </p>
          <Link
            href="/login?callbackUrl=/bridal-studio"
            className="rounded-full bg-[#8b2e2e] px-5 py-2 text-xs font-semibold text-white"
          >
            Sign in to Create Planner
          </Link>
        </div>
      ) : null}

      {/* Event Planner & Shortlist */}
      {data.events.length > 0 ? (
        <div className="rounded-3xl border border-[#e5d9cc] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div className="flex flex-wrap gap-2">
              {data.events.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEventId(ev.id)}
                  className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                    activeEvent?.id === ev.id
                      ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                      : "border-neutral-200 bg-[#faf8f6] text-[#2b1a16]"
                  }`}
                >
                  {ev.title} ({ev.productIds.length})
                </button>
              ))}
            </div>
            {data.profile ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleShareBoard}
              >
                <Share2 className="mr-1.5 size-3.5" />
                Share Family Moodboard
              </Button>
            ) : null}
          </div>

          {activeEvent ? (
            <div className="mt-5 space-y-4">
              {(() => {
                const picked = activeEvent.productIds
                  .map((id) => data.catalogue.find((p) => p.id === id))
                  .filter((x): x is NonNullable<typeof x> => Boolean(x));
                const spent = picked.reduce((sum, p) => sum + p.price, 0);
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#faf8f6] px-5 py-4">
                      <div>
                        <p className="text-xs font-semibold text-[#8b2e2e] uppercase">
                          {activeEvent.title}
                        </p>
                        <p className="text-sm text-neutral-700">
                          Selected: <strong>{formatCurrency(spent)}</strong> / Budget:{" "}
                          <strong>{formatCurrency(activeEvent.allocatedBudget)}</strong>
                        </p>
                      </div>
                      {picked.length > 0 ? (
                        <Button
                          type="button"
                          disabled={pending}
                          onClick={() => handleAddEventToCart(activeEvent.productIds)}
                          className="rounded-full bg-[#2b1a16] text-white hover:bg-[#8b2e2e]"
                        >
                          <ShoppingBag className="mr-1.5 size-4" />
                          Add {activeEvent.title} Pieces to Bag
                        </Button>
                      ) : null}
                    </div>

                    {picked.length === 0 ? (
                      <p className="rounded-xl border border-dashed py-6 text-center text-xs text-neutral-500">
                        Shortlist pieces from the Regional &amp; Ceremonial Discovery grid below for{" "}
                        {activeEvent.title}.
                      </p>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-4">
                        {picked.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center gap-3 rounded-xl border border-neutral-200 p-2.5"
                          >
                            <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[#faf8f6]">
                              {p.image ? (
                                <Image
                                  src={p.image}
                                  alt={p.name}
                                  fill
                                  className="object-cover"
                                />
                              ) : null}
                            </div>
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/products/${p.slug}`}
                                className="line-clamp-1 text-xs font-semibold text-[#2b1a16]"
                              >
                                {p.name}
                              </Link>
                              <p className="text-xs font-bold text-[#8b2e2e]">
                                {formatCurrency(p.price)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Regional Bridal Discovery */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-2xl text-[#2b1a16]">
            Regional Bridal &amp; Festive Discovery
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {["All", ...REGIONS].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setActiveRegionFilter(r)}
                className={`rounded-full border px-3 py-1 text-xs ${
                  activeRegionFilter === r
                    ? "border-[#8b2e2e] bg-[#8b2e2e] text-white"
                    : "border-neutral-200 bg-white text-neutral-700"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          {visibleCatalogue.slice(0, 12).map((p) => {
            const shortlisted = Boolean(
              activeEvent && activeEvent.productIds.includes(p.id),
            );
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-3"
              >
                <Link href={`/products/${p.slug}`}>
                  <div className="relative aspect-square overflow-hidden rounded-xl bg-[#faf8f6]">
                    {p.image ? (
                      <Image src={p.image} alt={p.name} fill className="object-cover" />
                    ) : null}
                  </div>
                  <p className="mt-2 text-[11px] font-medium text-[#8b2e2e] uppercase">
                    {p.categoryName}
                  </p>
                  <p className="line-clamp-1 text-sm font-semibold text-[#2b1a16]">
                    {p.name}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[#8b2e2e]">
                    {formatCurrency(p.price)}
                  </p>
                </Link>
                {activeEvent && data.isOwner ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={shortlisted ? "default" : "outline"}
                    disabled={pending}
                    onClick={() => handleToggleProduct(activeEvent.id, p.id)}
                    className="mt-2.5 w-full text-xs"
                  >
                    {shortlisted ? (
                      <>
                        <Check className="mr-1 size-3.5" />
                        In {activeEvent.title}
                      </>
                    ) : (
                      <>
                        <Plus className="mr-1 size-3.5" />
                        Shortlist for {activeEvent.title}
                      </>
                    )}
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bridal Styling Consultation Booking */}
      <form
        onSubmit={handleConsultation}
        className="grid gap-4 rounded-3xl border border-[#e5d9cc] bg-white p-6 md:grid-cols-12"
      >
        <div className="md:col-span-5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e] uppercase">
            <Heart className="size-3.5" />
            Concierge Service
          </span>
          <h2 className="mt-1 font-serif text-2xl text-[#2b1a16]">
            Book a Private Bridal Consultation
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
            Schedule a video styling consultation with Vidyora specialists to coordinate
            multi-event trousseau jewellery.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:col-span-7">
          <input
            type="text"
            required
            placeholder="Your Name"
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            className="h-10 rounded-xl border border-neutral-200 px-3 text-sm"
          />
          <input
            type="email"
            required
            placeholder="Email Address"
            value={cEmail}
            onChange={(e) => setCEmail(e.target.value)}
            className="h-10 rounded-xl border border-neutral-200 px-3 text-sm"
          />
          <input
            type="tel"
            required
            placeholder="Phone / WhatsApp"
            value={cPhone}
            onChange={(e) => setCPhone(e.target.value)}
            className="h-10 rounded-xl border border-neutral-200 px-3 text-sm"
          />
          <input
            type="date"
            required
            value={cDate}
            onChange={(e) => setCDate(e.target.value)}
            className="h-10 rounded-xl border border-neutral-200 px-3 text-sm"
          />
          <input
            type="text"
            placeholder="Outfit colours or ceremony notes (optional)"
            value={cNotes}
            onChange={(e) => setCNotes(e.target.value)}
            className="h-10 rounded-xl border border-neutral-200 px-3 text-sm sm:col-span-2"
          />
          <Button
            type="submit"
            disabled={pending}
            className="rounded-full bg-[#8b2e2e] text-white sm:col-span-2"
          >
            <Calendar className="mr-1.5 size-4" />
            Request Bridal Consultation
          </Button>
        </div>
      </form>
    </div>
  );
}
