import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bell } from "lucide-react";
import { requireAuthOrRedirect } from "@/lib/auth-helpers";
import { getMyNotifications } from "@/actions/notifications/manage-notifications";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Your Vidyora order alerts, price drops, restocks, and Q&A updates.",
};

export default async function NotificationsPage() {
  await requireAuthOrRedirect("/account/notifications");
  const { items, unreadCount } = await getMyNotifications(50);

  return (
    <div className="bg-[#faf8f6]">
      <div className="mx-auto max-w-3xl px-4 py-10 md:px-6 md:py-14">
        <Link
          href={ROUTES.account}
          className="inline-flex items-center gap-2 text-sm text-[#8b2e2e] hover:underline"
        >
          <ArrowLeft className="size-4" />
          Back to Account
        </Link>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl text-brand sm:text-4xl">
              Notification Inbox
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              {unreadCount > 0
                ? `${unreadCount} unread notifications`
                : "All notifications read"}
            </p>
          </div>
        </div>

        <div className="mt-8 space-y-3">
          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#e5d9cc] bg-white px-6 py-12 text-center">
              <Bell className="mx-auto size-8 text-[#8b2e2e]/50" />
              <p className="mt-3 font-medium text-[#2b1a16]">
                No notifications yet
              </p>
              <p className="mt-1 text-sm text-neutral-500">
                Order milestones, restock alerts, and answers from sellers will appear here.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-5 transition ${
                  item.isRead
                    ? "border-neutral-200 bg-white"
                    : "border-[#8b2e2e]/30 bg-[#faf4f0]"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium text-[#2b1a16]">{item.title}</p>
                    <p className="mt-1 text-sm text-neutral-600">{item.body}</p>
                    {item.href ? (
                      <Link
                        href={item.href}
                        className="mt-2 inline-block text-xs font-semibold text-[#8b2e2e] hover:underline"
                      >
                        Open details →
                      </Link>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-xs text-neutral-400">
                    {new Date(item.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
