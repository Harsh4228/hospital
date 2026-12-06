"use client";

import { Bell, BedDouble, FlaskConical, Package, Pill, SprayCan, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/button";
import { SkeletonList } from "@/shared/components/skeleton";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import {
  useAcknowledgeNotification,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationCounts,
  useNotifications,
} from "../hooks/use-notifications";
import type { Notification, NotificationKind } from "../types";

const icons: Record<NotificationKind, LucideIcon> = {
  LAB_RESULT: FlaskConical,
  LAB_CRITICAL: TriangleAlert,
  PHARMACY_STOCK_LOW: Pill,
  INVENTORY_STOCK_LOW: Package,
  IPD_ADMISSION: BedDouble,
  CSSD_RECALL: SprayCan,
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function CriticalAlert({ item, onOpen }: { item: Notification; onOpen: () => void }) {
  const { hospital } = useSessionInfo();
  const acknowledge = useAcknowledgeNotification();
  return (
    <li className="flex flex-col gap-2 rounded-sm border border-critical bg-critical-soft p-3">
      <div className="flex items-start gap-2 text-critical">
        <TriangleAlert size={20} aria-hidden className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-label font-semibold">
            <span className="sr-only">Critical: </span>
            {item.title}
          </p>
          {item.body && <p className="text-label text-ink">{item.body}</p>}
          <p className="font-mono text-caption text-ink-muted">{formatDateTime(item.createdAt, hospital.timezone)}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="danger"
          disabled={acknowledge.isPending}
          onClick={() => acknowledge.mutate(item.id, { onSuccess: () => toast("Critical alert acknowledged") })}
        >
          Acknowledge alert
        </Button>
        {item.link && (
          <Link href={item.link} onClick={onOpen} className="text-label font-medium text-primary underline-offset-2 hover:underline">
            Open report
          </Link>
        )}
      </div>
    </li>
  );
}

function NotificationItem({ item, onOpen }: { item: Notification; onOpen: () => void }) {
  const { hospital } = useSessionInfo();
  const markRead = useMarkNotificationRead();
  const Icon = icons[item.kind];
  const unread = !item.readAt;
  const open = () => {
    if (unread) markRead.mutate(item.id);
    onOpen();
  };
  const text = (
    <>
      <span className={`block text-label ${unread ? "font-semibold text-ink" : "text-ink-muted"}`}>{item.title}</span>
      {item.body && <span className="block text-caption text-ink-muted">{item.body}</span>}
      <span className="block font-mono text-caption text-ink-muted">{formatDateTime(item.createdAt, hospital.timezone)}</span>
    </>
  );
  return (
    <li className={`flex items-start gap-3 px-3 py-2.5 ${unread ? "bg-primary-soft/40" : ""}`}>
      <Icon size={20} aria-hidden className={`mt-0.5 shrink-0 ${unread ? "text-primary" : "text-ink-muted"}`} />
      <div className="min-w-0 flex-1">
        {item.link ? (
          <Link href={item.link} onClick={open} className="block hover:underline">
            {text}
          </Link>
        ) : (
          text
        )}
      </div>
      {unread && (
        <button
          type="button"
          className="shrink-0 rounded-sm px-2 py-1 text-caption font-medium text-primary hover:bg-surface-sunken"
          disabled={markRead.isPending}
          onClick={() => markRead.mutate(item.id)}
          aria-label={`Mark read: ${item.title}`}
        >
          Mark read
        </button>
      )}
    </li>
  );
}

function NotificationPanel({ hasCritical, onClose }: { hasCritical: boolean; onClose: () => void }) {
  const critical = useNotifications({ critical: true, pageSize: 20 }, { enabled: hasCritical });
  const recent = useNotifications({ pageSize: 15 });
  const markAll = useMarkAllNotificationsRead();
  // Unacknowledged critical alerts are shown above, not twice.
  const pending = critical.data?.data ?? [];
  const others = (recent.data?.data ?? []).filter((n) => !(n.kind === "LAB_CRITICAL" && !n.acknowledgedAt));
  const anyUnread = (recent.data?.data ?? []).some((n) => !n.readAt);

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 z-30 mt-1 flex max-h-[min(560px,calc(100vh-64px))] w-[min(380px,calc(100vw-16px))] flex-col rounded-md border border-border bg-surface shadow-overlay"
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="text-label font-semibold">Notifications</h2>
        <Button size="sm" variant="ghost" disabled={!anyUnread || markAll.isPending} onClick={() => markAll.mutate(undefined)}>
          Mark all read
        </Button>
      </div>
      <div className="overflow-y-auto">
        {hasCritical && (
          <section aria-label="Critical alerts" className="border-b border-border p-3">
            {critical.isPending ? (
              <SkeletonList rows={1} />
            ) : (
              <ul className="flex flex-col gap-2">
                {pending.map((item) => (
                  <CriticalAlert key={item.id} item={item} onOpen={onClose} />
                ))}
              </ul>
            )}
          </section>
        )}
        {recent.isPending ? (
          <div className="px-3">
            <SkeletonList rows={3} />
          </div>
        ) : recent.isError ? (
          <p className="px-3 py-4 text-label text-ink-muted">Notifications could not be loaded. They will try again shortly.</p>
        ) : others.length === 0 && pending.length === 0 ? (
          <p className="px-3 py-6 text-center text-label text-ink-muted">No notifications yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {others.map((item) => (
              <NotificationItem key={item.id} item={item} onOpen={onClose} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// The bell in the top bar: unread count as a number, critical alerts in red with a word, and a
// panel with the latest notifications. Polls every 30 seconds.
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const counts = useNotificationCounts();
  const unread = counts.data?.unread ?? 0;
  const critical = counts.data?.critical ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const label = ["Notifications", unread > 0 ? `${unread} unread` : "none unread", critical > 0 ? plural(critical, "critical alert") : null]
    .filter(Boolean)
    .join(", ");

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      {critical > 0 && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="hidden items-center gap-1.5 rounded-pill bg-critical px-2.5 py-1 text-label font-semibold text-surface sm:inline-flex"
        >
          <TriangleAlert size={16} aria-hidden />
          {critical} critical
        </button>
      )}
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`relative grid size-9 place-items-center rounded-sm hover:bg-surface-sunken ${critical > 0 ? "text-critical" : "text-ink"}`}
      >
        <Bell size={20} aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className={`absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-pill px-1 font-mono text-[11px] font-semibold ${
              critical > 0 ? "bg-critical text-surface" : "bg-primary text-on-primary"
            }`}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {/* Announces new critical alerts to screen readers when the count rises. */}
      <span role="status" className="sr-only">
        {critical > 0 ? `${plural(critical, "critical alert")} waiting for acknowledgement` : ""}
      </span>
      {open && <NotificationPanel hasCritical={critical > 0} onClose={() => setOpen(false)} />}
    </div>
  );
}
