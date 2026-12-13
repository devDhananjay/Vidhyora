"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Store,
  Package,
  FolderTree,
  ShoppingCart,
  Star,
  Tag,
  DollarSign,
  Settings,
  BarChart3,
  TrendingUp,
  RotateCcw,
  Wallet,
  MapPin,
  CircleHelp,
  Menu,
  X,
  PanelTop,
  Home,
  Globe,
  Mail,
  MessageSquare,
  MessagesSquare,
  BookOpen,
  Clock,
  Share2,
  Award,
  Sliders,
  FileSpreadsheet,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand/brand-logo";
import type { AdminNavBadges } from "@/lib/admin/nav-badges";
// Dark / light mode — on hold for now
// import { ThemeToggle } from "@/components/theme/theme-toggle";

const ADMIN_NAV = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
  { label: "Users", href: "/admin/users", icon: Users },
  { label: "Seller Admins", href: "/admin/sellers", icon: Store },
  { label: "Products", href: "/admin/products", icon: Package },
  { label: "SEO Command Center", href: "/admin/seo", icon: Globe },
  { label: "Merchant Catalogue", href: "/admin/merchant", icon: Share2 },
  { label: "Meesho Sync", href: "/admin/meesho", icon: Share2 },
  { label: "Inventory", href: "/admin/inventory", icon: TrendingUp },
  { label: "Categories", href: "/admin/categories", icon: FolderTree },
  { label: "Mega Menu", href: "/admin/mega-menu", icon: PanelTop },
  { label: "Homepage", href: "/admin/homepage", icon: Home },
  { label: "Website Settings", href: "/admin/settings", icon: Globe },
  { label: "Stores", href: "/admin/stores", icon: MapPin },
  { label: "Blog", href: "/admin/blog", icon: BookOpen },
  { label: "Emails", href: "/admin/emails", icon: Mail },
  { label: "Consultations", href: "/admin/consultations", icon: Clock },
  { label: "Contact", href: "/admin/contact-messages", icon: MessageSquare },
  { label: "Live Chat", href: "/admin/support-chat", icon: MessagesSquare },
  { label: "Help", href: "/admin/help", icon: CircleHelp },
  { label: "Orders", href: "/admin/orders", icon: ShoppingCart },
  { label: "Order SLA", href: "/admin/orders/sla", icon: Clock },
  { label: "Returns", href: "/admin/returns", icon: RotateCcw },
  { label: "Reviews", href: "/admin/reviews", icon: Star },
  { label: "Gift Vouchers", href: "/admin/gift-vouchers", icon: Tag },
  { label: "Gift card refunds", href: "/admin/gift-card-refunds", icon: RotateCcw },
  { label: "Coupons", href: "/admin/coupons", icon: Tag },
  { label: "Loyalty & Rewards", href: "/admin/loyalty", icon: Award },
  { label: "Operations & Flags", href: "/admin/operations", icon: Sliders },
  { label: "Payments", href: "/admin/payments", icon: DollarSign },
  { label: "Payouts", href: "/admin/payouts", icon: Wallet },
  { label: "Analytics", href: "/admin/analytics", icon: BarChart3 },
];

const SELLER_NAV = [
  { label: "Dashboard", href: "/seller", icon: LayoutDashboard },
  { label: "Products", href: "/seller/products", icon: Package },
  { label: "Bulk Import", href: "/seller/products/import", icon: FileSpreadsheet },
  { label: "Merchandising Studio", href: "/seller/studio", icon: Sparkles },
  { label: "Orders", href: "/seller/orders", icon: ShoppingCart },
  { label: "Inventory", href: "/seller/inventory", icon: TrendingUp },
  { label: "Returns", href: "/seller/returns", icon: RotateCcw },
  { label: "Payments", href: "/seller/payments", icon: Wallet },
  { label: "Analytics", href: "/seller/analytics", icon: BarChart3 },
  { label: "Team & Staff", href: "/seller/staff", icon: Users },
  { label: "Profile & KYC", href: "/seller/profile", icon: Store },
  { label: "Settings", href: "/seller/settings", icon: Settings },
];

const SUPER_ADMIN_ONLY_HREFS = new Set([
  "/admin/settings",
  "/admin/seo",
  "/admin/gift-vouchers",
  "/admin/consultations",
  "/admin/blog",
  "/admin/emails",
]);

function badgeForHref(
  href: string,
  badges: AdminNavBadges | undefined,
): number | null {
  if (!badges) return null;
  if (href === "/admin/products") {
    return badges.pendingProductApprovals > 0
      ? badges.pendingProductApprovals
      : null;
  }
  if (href === "/admin/support-chat") {
    return badges.openLiveChats > 0 ? badges.openLiveChats : null;
  }
  return null;
}

export function DashboardShell({
  variant,
  userName,
  userRole,
  navBadges,
  extraLinks,
  children,
}: {
  variant: "admin" | "seller";
  userName?: string | null;
  userRole?: string | null;
  /** Super Admin only — pending approvals + open chats */
  navBadges?: AdminNavBadges;
  extraLinks?: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  const isSuper = userRole === "SUPER_ADMIN";
  const items =
    variant === "admin"
      ? ADMIN_NAV.filter(
          (item) => isSuper || !SUPER_ADMIN_ONLY_HREFS.has(item.href),
        )
      : SELLER_NAV;
  // Only Super Admin sees sidebar count badges
  const badges = isSuper ? navBadges : undefined;
  const badge =
    variant === "admin"
      ? isSuper
        ? "Super Admin"
        : "Admin"
      : "Seller Admin";
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  const lockMainScroll = pathname === "/admin/support-chat";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-surface text-foreground print:h-auto print:overflow-visible print:bg-white">
      <header className="z-50 shrink-0 border-b border-border bg-background print:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-full text-brand hover:bg-brand/5 lg:hidden"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <Link href="/" className="shrink-0" aria-label="VIDYORA home">
              <BrandLogo size="sm" priority className="h-10 w-10 sm:h-12 sm:w-12" />
            </Link>
            <span className="truncate rounded-full bg-brand/10 px-2.5 py-1 text-[10px] font-medium tracking-[0.16em] text-brand uppercase">
              {badge}
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground sm:gap-4">
            {/* Dark / light mode — on hold for now
            <ThemeToggle />
            */}
            {extraLinks?.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="hidden hover:text-brand sm:inline"
              >
                {link.label}
              </Link>
            ))}
            {userName ? (
              <span className="hidden max-w-[140px] truncate text-foreground md:inline">
                {userName}
              </span>
            ) : null}
          </div>
        </div>

        {/* Mobile quick links strip */}
        <div className="border-t border-border lg:hidden">
          <div className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.slice(0, 6).map((item) => (
              <NavLink
                key={item.href}
                item={item}
                count={badgeForHref(item.href, badges)}
                compact
              />
            ))}
          </div>
        </div>
      </header>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-[60] print:hidden lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close menu backdrop"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[min(86vw,20rem)] flex-col bg-background shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">{badge}</p>
                {userName ? (
                  <p className="text-xs text-muted-foreground">{userName}</p>
                ) : null}
              </div>
              <button
                type="button"
                className="rounded-full p-2 text-muted-foreground hover:bg-muted"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
              >
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {items.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  count={badgeForHref(item.href, badges)}
                  onNavigate={() => setMobileOpen(false)}
                />
              ))}
            </nav>
            {extraLinks?.length ? (
              <div className="space-y-1 border-t border-border p-3">
                {extraLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-brand"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 print:block print:min-h-0 print:overflow-visible">
        <aside className="hidden h-full w-64 shrink-0 overflow-y-auto border-r border-border bg-background print:hidden lg:block">
          <nav className="space-y-1 p-4">
            {items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                count={badgeForHref(item.href, badges)}
              />
            ))}
          </nav>
        </aside>
        <main
          className={cn(
            "min-h-0 min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:p-8 print:overflow-visible print:p-0",
            lockMainScroll
              ? "flex flex-col overflow-hidden print:block"
              : "overflow-y-auto",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

function NavCountBadge({
  count,
  active,
  compact,
}: {
  count: number;
  active?: boolean;
  compact?: boolean;
}) {
  const label = count > 99 ? "99+" : String(count);
  return (
    <span
      className={cn(
        "inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
        compact ? "ml-0.5 h-4 min-w-4 px-1" : "ml-auto h-5",
        active
          ? "bg-white/20 text-white"
          : "bg-[#8b2e2e] text-white",
      )}
    >
      {label}
    </span>
  );
}

function NavLink({
  item,
  count = null,
  compact = false,
  onNavigate,
}: {
  item: (typeof ADMIN_NAV)[number];
  count?: number | null;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const Icon = item.icon;
  const root = item.href === "/admin" || item.href === "/seller";
  const active = root
    ? pathname === item.href
    : item.href === "/admin/orders"
      ? pathname === "/admin/orders" ||
        (/^\/admin\/orders\/[^/]+$/.test(pathname) &&
          pathname !== "/admin/orders/sla")
      : pathname === item.href || pathname.startsWith(`${item.href}/`);

  if (compact) {
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        className={cn(
          "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12px] whitespace-nowrap transition",
          active
            ? "border-[#8b2e2e] bg-[#8b2e2e] text-white shadow-sm"
            : "border-[#ead9c4] bg-[#faf6f0] text-[#8b2e2e] hover:border-[#d4b896] hover:bg-white",
        )}
      >
        <Icon className="size-3.5" strokeWidth={1.75} />
        {item.label}
        {count != null ? (
          <NavCountBadge count={count} active={active} compact />
        ) : null}
      </Link>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-3 rounded-r-lg px-3 py-2.5 text-sm transition",
        active
          ? "bg-accent font-medium text-brand shadow-[inset_3px_0_0_var(--brand)]"
          : "text-muted-foreground hover:bg-muted hover:text-brand",
      )}
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.5} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {count != null ? <NavCountBadge count={count} active={active} /> : null}
    </Link>
  );
}
