"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Handshake, Heart, MapPin, User } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { MegaNav } from "@/components/storefront/mega-nav";
import { MobileSearchButton } from "@/components/storefront/mobile-search";
import { SearchTypeahead } from "@/components/storefront/search-typeahead";
// Dark / light mode — on hold for now
// import { ThemeToggle } from "@/components/theme/theme-toggle";
import { ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/types/user";
import { UserMenu } from "@/components/auth/user-menu";
import type { MegaMenuItem } from "@/lib/nav/mega-menu-data";

type StorefrontHeaderProps = {
  user: SessionUser | null;
  cartSlot: React.ReactNode;
  wishlistSlot?: React.ReactNode;
  megaMenu: MegaMenuItem[];
};

/** Hysteresis avoids rapid sticky compact flicker near the threshold. */
const COMPACT_ON_Y = 96;
const COMPACT_OFF_Y = 40;

export function StorefrontHeader({
  user,
  cartSlot,
  wishlistSlot,
  megaMenu,
}: StorefrontHeaderProps) {
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(false);

  useEffect(() => {
    let ticking = false;

    function applyScroll() {
      const y = window.scrollY;
      let next = compactRef.current;
      if (!next && y >= COMPACT_ON_Y) next = true;
      else if (next && y <= COMPACT_OFF_Y) next = false;

      if (next !== compactRef.current) {
        compactRef.current = next;
        setCompact(next);
      }
      ticking = false;
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(applyScroll);
    }

    applyScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-storefront-header
      className={cn(
        "relative z-50 overflow-visible border-b border-border bg-[#fffaf6] transition-[box-shadow,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] md:sticky md:top-0 md:bg-background/95 md:backdrop-blur-sm print:hidden",
        compact &&
          "md:shadow-[0_4px_18px_rgba(43,26,22,0.08)] md:dark:shadow-[0_4px_18px_rgba(0,0,0,0.35)]",
      )}
    >
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-6 md:py-1.5">
        <Link
          href={ROUTES.home}
          aria-label="VIDYORA home"
          className="inline-flex shrink-0 items-center gap-2 text-brand md:hidden"
        >
          <Image
            src="/brand/vidyora-monogram-clear.png"
            alt=""
            width={36}
            height={36}
            priority
            className="size-9 object-contain"
          />
          <span className="flex flex-col">
            <span className="font-serif text-lg leading-none tracking-[0.14em]">VIDYORA</span>
            <span className="mt-0.5 font-script text-sm leading-none text-[#805939]">by Vidushi</span>
          </span>
        </Link>
        <Link
          href={ROUTES.home}
          className={cn(
            "hidden shrink-0 items-end gap-1 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex",
            compact && "scale-[0.92] gap-0.5 md:scale-[0.9]",
          )}
          aria-label="VIDYORA home"
        >
          <BrandLogo
            size="md"
            priority
            className="!h-12 !w-12 sm:!h-[72px] sm:!w-[72px] md:!h-20 md:!w-20"
          />
          {/* Quiet designer credit — locked to wordmark, no tilt */}
          <span
            className={cn(
              "mb-[0.55rem] whitespace-nowrap font-[family-name:var(--font-caveat)] leading-none text-[#9a6f45]/75 sm:mb-[0.85rem] md:mb-[1rem]",
              "text-[11px] sm:text-[12px] md:text-[13px]",
              compact &&
                "mb-[0.4rem] text-[9px] sm:mb-[0.6rem] sm:text-[10px] md:mb-[0.7rem] md:text-[10px]",
            )}
          >
            by Vidushi
          </span>
        </Link>

        <div className="hidden flex-1 justify-center md:flex">
          <SearchTypeahead
            className="w-full max-w-xl"
            compact={compact}
            placeholder="Search necklace, ring, earrings…"
          />
        </div>

        <nav aria-label="Shopping shortcuts" className="ml-auto flex items-center text-brand max-md:[&>:is(a,button):not(.hidden)]:grid max-md:[&>:is(a,button):not(.hidden)]:size-11 max-md:[&>:is(a,button):not(.hidden)]:place-items-center sm:gap-1">
          {/* Dark / light mode — on hold for now
          <ThemeToggle />
          */}
          <Link
            href={ROUTES.partner}
            className="relative z-20 mr-1 hidden items-center gap-1.5 rounded-full border border-brand/20 bg-brand/5 px-3 py-1.5 text-[12px] font-medium text-brand transition duration-500 hover:bg-brand hover:text-primary-foreground md:inline-flex"
          >
            <Handshake className="size-3.5" strokeWidth={1.75} />
            <span className="hidden md:inline">Partner with Us</span>
          </Link>
          <Link
            href={ROUTES.storeLocator}
            className="hidden rounded-full p-2 text-brand hover:bg-brand/5 md:block"
            aria-label="Store locator"
          >
            <MapPin className="size-5" strokeWidth={1.5} />
          </Link>
          {user ? (
            <>
              {wishlistSlot ?? (
                <Link
                  href={ROUTES.wishlist}
                  className="rounded-full p-2 text-brand hover:bg-brand/5"
                  aria-label="Wishlist"
                >
                  <Heart className="size-5" strokeWidth={1.5} />
                </Link>
              )}
              <UserMenu user={user} />
              {cartSlot}
            </>
          ) : (
            <>
              {wishlistSlot}
              <Link
                href="/login"
                className="rounded-full p-2 text-brand hover:bg-brand/5"
                aria-label="Login"
              >
                <User className="size-5" strokeWidth={1.5} />
              </Link>
              {cartSlot}
            </>
          )}
        </nav>
      </div>

      <div className="flex gap-2 px-4 pb-2 md:hidden">
        <MobileSearchButton />
        <Link
          href={ROUTES.storeLocator}
          aria-label="Store locator"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-brand"
        >
          <MapPin className="size-5" strokeWidth={1.5} />
        </Link>
      </div>

      {/* Desktop mega nav — soft collapse (grid rows) to avoid sticky blink */}
      <div
        className={cn(
          "hidden md:grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
          compact
            ? "pointer-events-none grid-rows-[0fr] opacity-0"
            : "grid-rows-[1fr] opacity-100",
        )}
        aria-hidden={compact}
      >
        <div className="min-h-0 overflow-hidden">
          <MegaNav items={megaMenu} disabled={compact} desktopOnly />
        </div>
      </div>

      {/* Mobile categories — always visible */}
      <div className="md:hidden">
        <MegaNav items={megaMenu} mobileOnly />
      </div>
    </header>
  );
}
