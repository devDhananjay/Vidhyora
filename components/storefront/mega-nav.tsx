"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { type MegaLink, type MegaMenuItem } from "@/lib/nav/mega-menu-data";
import { vidyoraAiEntryHref } from "@/lib/vidyora-ai/entry";
import { cn } from "@/lib/utils";
import {
  IconBangles,
  IconDaily,
  IconDiamond,
  IconEarrings,
  IconGem,
  IconGift,
  IconGiftCard,
  IconGiftFinder,
  IconNecklace,
  IconRing,
  IconVidyoraAi,
  IconWedding,
  JewelleryLineIcon,
} from "@/components/storefront/jewellery-icons";

const NAV_ICONS = {
  all: IconNecklace,
  gold: IconBangles,
  diamond: IconDiamond,
  earrings: IconEarrings,
  daily: IconDaily,
  gemstone: IconGem,
  wedding: IconWedding,
  gifting: IconGift,
  "gift-card": IconGiftCard,
  "gift-finder": IconGiftFinder,
  "vidyora-ai": IconVidyoraAi,
  under50k: IconRing,
} as const;

const GIFT_CARD_FACES = [
  { face: "bg-[#f6efe4]", ink: "text-[#3d1418]", mute: "text-[#8b2e2e]/70", chip: "border-[#c4a574]/70 text-[#6e4b1e]" },
  { face: "bg-[#efe2cc]", ink: "text-[#4a1520]", mute: "text-[#7a3a32]/75", chip: "border-[#b08d57]/80 text-[#6e4b1e]" },
  { face: "bg-[#6b2428]", ink: "text-[#f6ead7]", mute: "text-[#e4c9a5]", chip: "border-[#e4c9a5]/50 text-[#f6ead7]" },
  { face: "bg-[#2a1014]", ink: "text-[#f0d9b8]", mute: "text-[#d4af37]", chip: "border-[#d4af37]/55 text-[#f0d9b8]" },
] as const;

function splitColumns<T>(items: T[], columnCount: number) {
  const perColumn = Math.ceil(items.length / columnCount);
  return Array.from({ length: columnCount }, (_, index) =>
    items.slice(index * perColumn, (index + 1) * perColumn),
  );
}

function resolvePanel(item: MegaMenuItem, sidebar: string) {
  const panel = item.panels?.[sidebar];
  if (panel) return panel;
  // Default "Category" / first tab → product links
  if (sidebar === item.sidebar[0] || sidebar === "Category" || sidebar === "Gifts for") {
    return {
      kind: (item.layout === "cards"
        ? "photo-cards"
        : item.layout === "gifts"
          ? "photo-cards"
          : "links") as MegaPanelKind,
      items: item.links,
    };
  }
  return null;
}

type MegaPanelKind = "links" | "photo-cards" | "metals";

export function MegaNav({
  items,
  disabled = false,
  mobileOnly = false,
  desktopOnly = false,
}: {
  items: MegaMenuItem[];
  disabled?: boolean;
  mobileOnly?: boolean;
  desktopOnly?: boolean;
}) {
  const menu = items.length > 0 ? items : [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [sidebar, setSidebar] = useState("Category");
  const [panelTop, setPanelTop] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [mobileOpenId, setMobileOpenId] = useState<string | null>(null);
  const [mobileSidebar, setMobileSidebar] = useState("Category");
  const closeTimer = useRef<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const active =
    !disabled && openId
      ? (menu.find((item) => item.id === openId) ?? null)
      : null;

  const mobileActive = mobileOpenId
    ? (menu.find((item) => item.id === mobileOpenId) ?? null)
    : null;

  function measurePanelTop() {
    const el = barRef.current;
    if (!el) return;
    setPanelTop(el.getBoundingClientRect().bottom);
  }

  function open(id: string) {
    if (disabled) return;
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    const item = menu.find((entry) => entry.id === id);
    setSidebar(item?.sidebar[0] ?? "Category");
    measurePanelTop();
    setOpenId(id);
  }

  function scheduleClose() {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenId(null), 160);
  }

  useEffect(() => {
    setMounted(true);
    return () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (disabled) setOpenId(null);
  }, [disabled]);

  useLayoutEffect(() => {
    if (!openId) return;
    measurePanelTop();
    function onReposition() {
      measurePanelTop();
    }
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, { passive: true });
    return () => {
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition);
    };
  }, [openId]);

  const mobileStrip = (
    <nav aria-label="Jewellery categories" className="border-t border-border/60 bg-background">
      <div className="flex snap-x gap-2 overflow-x-auto overscroll-x-contain px-4 py-2 scroll-px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {menu.map((item) => {
          const Icon =
            NAV_ICONS[item.id as keyof typeof NAV_ICONS] ?? IconNecklace;
          const selected = mobileOpenId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-expanded={selected}
              onClick={() => {
                if (mobileOpenId === item.id) {
                  setMobileOpenId(null);
                  return;
                }
                setMobileSidebar(item.sidebar[0] ?? "Category");
                setMobileOpenId(item.id);
              }}
              className={cn(
                "flex min-h-11 min-w-[4.25rem] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-xl border px-2 py-1.5 transition",
                selected
                  ? "border-brand/25 bg-accent text-brand"
                  : "border-transparent text-brand hover:bg-secondary",
              )}
            >
              <Icon className="size-5" />
              <span className="text-center text-[11px] font-medium whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {mobileActive ? (
        <div className="max-h-[55dvh] overflow-y-auto overscroll-contain border-t border-border bg-background px-4 pb-4 pt-3">
          <div className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {mobileActive.sidebar.map((tab) => {
              const selected = mobileSidebar === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMobileSidebar(tab)}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-[12px]",
                    selected
                      ? "bg-[#8b2e2e] text-white"
                      : "bg-[#f6ebe8] text-[#8b2e2e]",
                  )}
                >
                  {tab}
                </button>
              );
            })}
          </div>
          <MobileOptions
            item={mobileActive}
            sidebar={mobileSidebar}
            onNavigate={() => setMobileOpenId(null)}
          />
          <Link
            href={mobileActive.href}
            onClick={() => setMobileOpenId(null)}
            {...toolLinkProps(mobileActive.href)}
            className="mt-3 flex items-center justify-center gap-1 rounded-full bg-[#8b2e2e] px-4 py-2.5 text-[13px] text-white"
          >
            View all {mobileActive.label}
            <ChevronRight className="size-4" />
          </Link>
        </div>
      ) : null}
    </nav>
  );

  if (mobileOnly) return mobileStrip;

  const panel =
    mounted && active
      ? createPortal(
          <div
            className="fixed inset-x-0 bottom-0 z-[60]"
            style={{ top: panelTop }}
            onMouseEnter={() => open(active.id)}
            onMouseLeave={scheduleClose}
          >
            <div className="border-t border-[#ead9c4] bg-[#fffaf6] shadow-[0_18px_40px_rgba(43,26,22,0.14)]">
              <MegaPanel
                item={active}
                sidebar={sidebar}
                setSidebar={setSidebar}
                onNavigate={() => setOpenId(null)}
              />
            </div>
            <div
              className="min-h-[min(48vh,420px)] flex-1 bg-[#2b1a16]/45 backdrop-blur-[2px]"
              onClick={() => setOpenId(null)}
              aria-hidden
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      ref={barRef}
      className={cn(
        "relative border-t border-neutral-100",
        desktopOnly ? "block" : "hidden md:block",
      )}
      onMouseLeave={scheduleClose}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-5 px-4 py-1 lg:gap-7">
        {menu.map((item) => {
          const Icon =
            NAV_ICONS[item.id as keyof typeof NAV_ICONS] ?? IconNecklace;
          const isActive = openId === item.id;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-expanded={isActive}
              onMouseEnter={() => open(item.id)}
              onFocus={() => open(item.id)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setOpenId(null);
              }}
              onClick={() => setOpenId(null)}
              {...toolLinkProps(item.href)}
              className={`relative flex flex-col items-center gap-1 py-1.5 transition ${
                isActive ? "text-[#8b2e2e]" : "text-[#8b2e2e]/85 hover:text-[#8b2e2e]"
              }`}
            >
              <Icon className="size-[18px] text-[#8b2e2e]" />
              <span className="text-[10px] font-semibold tracking-[0.14em] text-[#8b2e2e] uppercase">
                {item.label}
              </span>
              {isActive ? (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#8b2e2e]" />
              ) : null}
            </Link>
          );
        })}
      </div>
      {panel}
    </div>
  );
}

function MobileOptions({
  item,
  sidebar,
  onNavigate,
}: {
  item: MegaMenuItem;
  sidebar: string;
  onNavigate: () => void;
}) {
  if (sidebar === "Smart Gift Finder") {
    return <GiftFinderSpotlight onNavigate={onNavigate} />;
  }
  const panel = resolvePanel(item, sidebar);
  if (!panel) {
    return (
      <p className="py-4 text-sm text-neutral-500">No options in this section yet.</p>
    );
  }
  if (panel.kind === "photo-cards" && panel.items.every((entry) => entry.href === "/gift-cards" || /₹/.test(entry.label))) {
    return <GiftAmountCards items={panel.items} onNavigate={onNavigate} />;
  }
  if (panel.kind === "metals") {
    return <MetalRow items={panel.items} onNavigate={onNavigate} />;
  }
  if (panel.kind === "photo-cards") {
    return (
      <div className="grid grid-cols-2 gap-3">
        {panel.items.map((link) => (
          <Link
            key={link.label}
            href={link.href}
            onClick={onNavigate}
            {...toolLinkProps(link.href)}
            className="rounded-xl bg-[#faf7f5] p-3 text-center"
          >
            <span className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-white">
              <JewelleryLineIcon label={link.label} className="size-6 text-[#6b3f32]" />
            </span>
            <span className="text-[13px] text-neutral-800">{link.label}</span>
          </Link>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-1">
      {panel.items.map((link) => (
        <OptionRow key={link.label} link={link} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

function MegaPanel({
  item,
  sidebar,
  setSidebar,
  onNavigate,
}: {
  item: MegaMenuItem;
  sidebar: string;
  setSidebar: (value: string) => void;
  onNavigate: () => void;
}) {
  const panel = resolvePanel(item, sidebar);

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[200px_minmax(0,1fr)_230px] items-stretch bg-[#fffaf6]">
      <aside className="border-r border-neutral-100 bg-[#fffaf6] py-4 pr-3">
        {item.sidebar.map((tab) => {
          const selected = sidebar === tab;
          return (
            <button
              key={tab}
              type="button"
              onMouseEnter={() => setSidebar(tab)}
              onClick={() => setSidebar(tab)}
              className={`flex w-full items-center justify-between rounded-r-lg px-4 py-2.5 text-left text-[13px] transition ${
                selected
                  ? "bg-[#f6ebe8] font-medium text-[#8b2e2e] shadow-[inset_3px_0_0_#8b2e2e]"
                  : "text-neutral-700 hover:bg-[#faf7f5]"
              }`}
            >
              <span>{tab}</span>
              {selected ? <ChevronRight className="size-4 text-[#8b2e2e]" /> : null}
            </button>
          );
        })}
      </aside>

      <div className="flex min-h-[320px] flex-col justify-between bg-[#fffaf6] px-6 py-5">
        <div>
          {sidebar === "Smart Gift Finder" ? (
            <GiftFinderSpotlight onNavigate={onNavigate} />
          ) : !panel ? (
            <p className="text-sm text-neutral-500">No options in this section yet.</p>
          ) : panel.kind === "photo-cards" ? (
            panel.items.every((entry) => entry.href === "/gift-cards" || /₹/.test(entry.label)) ? (
              <GiftAmountCards items={panel.items} onNavigate={onNavigate} />
            ) : (
              <PhotoCards items={panel.items} onNavigate={onNavigate} />
            )
          ) : panel.kind === "metals" ? (
            <MetalRow items={panel.items} onNavigate={onNavigate} />
          ) : (
            <LinkGrid items={panel.items} onNavigate={onNavigate} />
          )}
        </div>
        {item.layout !== "cards" && sidebar !== "Smart Gift Finder" ? (
          <Banner item={item} onNavigate={onNavigate} />
        ) : null}
      </div>

      <Promo item={item} onNavigate={onNavigate} />
    </div>
  );
}

function isVidyoraAiHref(href: string) {
  return (
    href === "/vidyora-ai" ||
    href.startsWith("/vidyora-ai/") ||
    href.startsWith("/vidyora-ai#") ||
    href.startsWith("/api/vidyora-ai/sso")
  );
}

function toolLinkProps(href: string) {
  if (!isVidyoraAiHref(href)) return {};
  // Guests hit login via SSO entry; open in a new tab after auth.
  return {
    href: href.startsWith("/api/vidyora-ai/sso")
      ? href
      : vidyoraAiEntryHref(href),
    target: "_blank" as const,
    rel: "noopener noreferrer",
  };
}

function OptionRow({
  link,
  onNavigate,
}: {
  link: MegaLink;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      {...toolLinkProps(link.href)}
      className="flex items-center gap-3 rounded-lg px-1 py-1.5 text-neutral-700 transition hover:bg-[#faf7f5] hover:text-[#8b2e2e]"
    >
      {link.swatch ? (
        <span
          className="size-8 shrink-0 rounded-full border border-neutral-200"
          style={{ backgroundColor: link.swatch }}
        />
      ) : (
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#f3eee8]">
          <JewelleryLineIcon
            label={link.label}
            className="size-[22px] text-[#6b3f32]"
          />
        </span>
      )}
      <span className="font-serif text-[14px] leading-snug">{link.label}</span>
    </Link>
  );
}

function LinkGrid({
  items,
  onNavigate,
}: {
  items: MegaLink[];
  onNavigate: () => void;
}) {
  const columns = splitColumns(items, 3);
  return (
    <div className="grid grid-cols-3 items-start gap-x-6">
      {columns.map((column, index) => (
        <div key={index} className="flex flex-col gap-1">
          {column.map((link) => (
            <OptionRow key={link.label} link={link} onNavigate={onNavigate} />
          ))}
        </div>
      ))}
    </div>
  );
}

function GiftAmountCards({
  items,
  onNavigate,
}: {
  items: MegaLink[];
  onNavigate: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
      {items.map((item, index) => {
        const tone = GIFT_CARD_FACES[index % GIFT_CARD_FACES.length];
        return (
          <Link
            key={item.label}
            href={item.href}
            onClick={onNavigate}
            className="group text-center"
          >
            <div className="relative aspect-[3/4] overflow-hidden rounded-[18px] bg-gradient-to-br from-[#d4af37] via-[#f3e2b8] to-[#8b2e2e] p-[1.5px] shadow-[0_14px_30px_rgba(61,20,24,0.14)] transition duration-500 group-hover:-translate-y-1 group-hover:shadow-[0_18px_36px_rgba(61,20,24,0.2)]">
              <div className={cn("relative flex h-full flex-col justify-between overflow-hidden rounded-[16.5px] px-3.5 py-4", tone.face)}>
                <span className="pointer-events-none absolute inset-3 rounded-[12px] border border-[#d4af37]/25" />
                <span className="pointer-events-none absolute left-5 top-5 size-5 border-l border-t border-[#d4af37]/55" />
                <span className="pointer-events-none absolute right-5 top-5 size-5 border-r border-t border-[#d4af37]/55" />
                <span className="pointer-events-none absolute bottom-5 left-5 size-5 border-b border-l border-[#d4af37]/55" />
                <span className="pointer-events-none absolute bottom-5 right-5 size-5 border-b border-r border-[#d4af37]/55" />
                <p className={cn("relative text-[9px] font-semibold tracking-[0.28em] uppercase", tone.mute)}>
                  Vidyora
                </p>
                <div className="relative text-center">
                  <p className={cn("font-serif text-[30px] leading-none tracking-tight", tone.ink)}>
                    {item.label}
                  </p>
                  <span className="mx-auto mt-3 block h-px w-10 bg-gradient-to-r from-transparent via-[#d4af37] to-transparent" />
                  <p className={cn("mt-3 text-[9px] tracking-[0.22em] uppercase", tone.mute)}>
                    Digital Gift Card
                  </p>
                </div>
                <span className={cn("relative mx-auto rounded-full border px-3 py-1 text-[9px] tracking-[0.16em] uppercase", tone.chip)}>
                  Buy now
                </span>
              </div>
            </div>
            <p className="mt-2.5 font-serif text-[14px] text-[#2b1a16]">{item.label}</p>
          </Link>
        );
      })}
    </div>
  );
}

function GiftFinderSpotlight({ onNavigate }: { onNavigate: () => void }) {
  const steps = [
    { title: "Who", detail: "Wife, mother, sister or a friend" },
    { title: "Occasion", detail: "Birthday, wedding or festive days" },
    { title: "Budget", detail: "Matched to jewellery in stock" },
  ];
  return (
    <div className="overflow-hidden rounded-[22px] border border-[#ead7c0] bg-[#fbf7f2] shadow-[0_16px_40px_rgba(61,20,24,0.06)]">
      <div className="grid md:grid-cols-[0.78fr_1.22fr]">
        <div className="relative flex min-h-[240px] flex-col justify-between bg-[#3d1418] px-6 py-7 text-[#f6ead7]">
          <div className="absolute inset-4 rounded-[16px] border border-[#d4af37]/25" />
          <p className="relative text-[10px] font-semibold tracking-[0.28em] uppercase">
            Vidyora Atelier
          </p>
          <div className="relative">
            <p className="font-serif text-[28px] leading-[1.15]">
              A gift chosen
              <br />
              with intention.
            </p>
            <span className="mt-4 block h-px w-12 bg-[#d4af37]" />
          </div>
          <p className="relative text-[11px] tracking-[0.18em] text-[#e4c9a5] uppercase">
            Private · Thoughtful · Ready to wrap
          </p>
        </div>
        <div className="flex flex-col justify-center px-6 py-6">
          <p className="text-[10px] font-semibold tracking-[0.22em] text-[#8b2e2e] uppercase">
            Smart Gift Finder
          </p>
          <h3 className="mt-1 font-serif text-[28px] leading-tight text-[#2b1a16]">
            Not sure what to gift?
          </h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-600">
            Three quiet questions. We match real Vidyora jewellery they can wear — with wrapping and a
            note at checkout.
          </p>
          <div className="mt-5 grid gap-3">
            {steps.map((step, index) => (
              <div key={step.title} className="flex items-center gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/70 font-serif text-[13px] text-[#8b2e2e]">
                  {index + 1}
                </span>
                <p className="text-sm text-neutral-700">
                  <span className="font-medium text-[#2b1a16]">{step.title}.</span> {step.detail}
                </p>
              </div>
            ))}
          </div>
          <Link
            href="/gift-finder"
            onClick={onNavigate}
            className="mt-6 inline-flex w-fit items-center gap-1.5 rounded-full bg-[#3d1418] px-6 py-2.5 text-[12px] tracking-[0.12em] text-[#f6ead7] uppercase"
          >
            Begin
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

function PhotoCards({
  items,
  onNavigate,
}: {
  items: MegaLink[];
  onNavigate: () => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-4">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          onClick={onNavigate}
          {...toolLinkProps(item.href)}
          className="group text-center"
        >
          <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-[#faf6f0]">
            <Image
              src={item.image}
              alt={item.label}
              fill
              className="object-cover object-top transition duration-500 group-hover:scale-105"
              sizes="160px"
            />
          </div>
          <p className="mt-2 text-[13px] text-neutral-800">{item.label}</p>
        </Link>
      ))}
    </div>
  );
}

function MetalRow({
  items,
  onNavigate,
}: {
  items: MegaLink[];
  onNavigate: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-4 pt-2 sm:gap-10">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          onClick={onNavigate}
          className="flex items-center gap-3 text-[13px] text-neutral-700 hover:text-[#8b2e2e]"
        >
          <span
            className="size-8 rounded-full border border-neutral-200"
            style={{ backgroundColor: item.swatch }}
          />
          {item.label}
        </Link>
      ))}
    </div>
  );
}

function Banner({
  item,
  onNavigate,
}: {
  item: MegaMenuItem;
  onNavigate: () => void;
}) {
  const thumbs = item.banner.thumbs.filter((thumb) => !thumb.includes("gift-packaging") && !thumb.includes("gift-bag"));
  return (
    <div className="mt-5 flex items-center gap-4 rounded-md border border-[#ead7c0] bg-[#f7f0e6] px-4 py-2.5">
      {thumbs.length ? (
      <div className="flex -space-x-2">
        {thumbs.map((thumb) => (
          <span
            key={thumb}
            className="relative size-9 overflow-hidden rounded-xl border border-white bg-white"
          >
            <Image src={thumb} alt="" fill className="object-contain p-0.5" sizes="36px" />
          </span>
        ))}
      </div>
      ) : (
        <span className="h-px w-8 bg-[#d4af37]" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-serif text-sm text-neutral-900">{item.banner.title}</p>
        <p className="text-xs text-neutral-500">{item.banner.subtitle}</p>
      </div>
      <Link
        href={item.banner.href}
        onClick={onNavigate}
        {...toolLinkProps(item.banner.href)}
        className="shrink-0 rounded-full bg-[#8b2e2e] px-5 py-2 text-xs text-white"
      >
        View All
      </Link>
    </div>
  );
}

function Promo({
  item,
  onNavigate,
}: {
  item: MegaMenuItem;
  onNavigate: () => void;
}) {
  if (item.id === "gift-card" || item.id === "gift-finder" || item.id === "vidyora-ai") {
    const giftCard = item.id === "gift-card";
    const ai = item.id === "vidyora-ai";
    return (
      <div className="border-l border-[#ead7c0] bg-[#fbf7f2] p-4">
        <Link
          href={item.promo.href}
          onClick={onNavigate}
          {...toolLinkProps(item.promo.href)}
          className="block overflow-hidden rounded-[18px] border border-[#d4af37]/35 bg-[#3d1418] px-5 py-8 text-[#f6ead7] shadow-[0_12px_28px_rgba(61,20,24,0.16)]"
        >
          <p className="text-[9px] font-semibold tracking-[0.26em] uppercase">
            {giftCard ? "Vidyora Gift Card" : ai ? "Seller Studio" : "Gift Concierge"}
          </p>
          <p className="mt-6 font-serif text-[26px] leading-tight">
            {giftCard ? "From ₹500" : ai ? "List everywhere" : "Chosen for them"}
          </p>
          <span className="mt-4 block h-px w-10 bg-[#d4af37]" />
          <p className="mt-4 text-[12px] leading-relaxed text-[#e4c9a5]">
            {giftCard
              ? "A private code. Spend it on VIDYORA Jewellery."
              : ai
                ? "Upload once. Map once. Sell on every marketplace."
                : "Three questions. Jewellery they will actually wear."}
          </p>
          <span className="mt-8 inline-flex items-center gap-1 text-[11px] tracking-[0.16em] text-[#f0d9b8] uppercase">
            {item.promo.cta}
            <ArrowUpRight className="size-3.5" />
          </span>
        </Link>
      </div>
    );
  }

  return (
    <div className="border-l border-neutral-100 bg-[#fffaf6] p-4">
      <Link
        href={item.promo.href}
        onClick={onNavigate}
        {...toolLinkProps(item.promo.href)}
        className="block"
      >
        <div className="relative h-44 overflow-hidden bg-[#f4f1ec]">
          <Image
            src={item.promo.image}
            alt={item.promo.title}
            fill
            className="object-cover object-top"
            sizes="220px"
          />
        </div>
        <p className="mt-3 font-serif text-sm leading-snug text-neutral-900">
          {item.promo.title}
        </p>
        <span className="mt-2 inline-flex items-center gap-1 text-[13px] text-[#8b2e2e]">
          {item.promo.cta}
          <ArrowUpRight className="size-3.5" />
        </span>
      </Link>
    </div>
  );
}
