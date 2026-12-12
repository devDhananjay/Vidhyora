"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import {
  getMyNotifications,
  markNotificationsRead,
  type NotificationRow,
} from "@/actions/notifications/manage-notifications";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    getMyNotifications(10).then((res) => {
      if (cancelled) return;
      setItems(res.items);
      setUnreadCount(res.unreadCount);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  function handleMarkAllRead() {
    startTransition(async () => {
      const res = await markNotificationsRead();
      if (res.success) {
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      }
    });
  }

  function handleItemClick(item: NotificationRow) {
    setOpen(false);
    if (!item.isRead) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      void markNotificationsRead(item.id);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className="relative rounded-full p-2 text-brand transition hover:bg-brand/5"
      >
        <Bell className="size-5" strokeWidth={1.5} />
        {unreadCount > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8b2e2e] px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-[#e5d9cc] bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <span className="font-serif text-base font-medium text-[#2b1a16]">
              Notifications
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={pending}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#8b2e2e] hover:underline"
              >
                <CheckCheck className="size-3.5" />
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100">
            {!loaded ? (
              <p className="px-4 py-6 text-center text-xs text-neutral-500">
                Loading notifications...
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-neutral-500">
                You&apos;re all caught up. Order updates, restock alerts, and answers appear here.
              </p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 text-left transition hover:bg-[#faf8f6] ${
                    item.isRead ? "bg-white" : "bg-[#faf5f2]"
                  }`}
                >
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => handleItemClick(item)}
                      className="block"
                    >
                      <p className="text-xs font-semibold text-[#2b1a16]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600">
                        {item.body}
                      </p>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleItemClick(item)}
                      className="block w-full text-left"
                    >
                      <p className="text-xs font-semibold text-[#2b1a16]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600">
                        {item.body}
                      </p>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="border-t border-neutral-100 px-4 py-2.5 text-center">
            <Link
              href="/account/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[#8b2e2e] hover:underline"
            >
              View all notifications →
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
