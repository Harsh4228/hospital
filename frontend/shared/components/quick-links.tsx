"use client";

import Link from "next/link";
import { NAVIGATION } from "@/shared/config/navigation";
import { useSessionInfo } from "@/shared/lib/session-context";

// Cards for the sections this user can open, skipping Home itself.
export function QuickLinks() {
  const { permissions } = useSessionInfo();
  const items = NAVIGATION.flatMap((group) => group.items).filter(
    (item) => item.href !== "/" && (!item.permission || permissions.has(item.permission)),
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-3 rounded-md border border-border bg-surface p-4 font-medium text-ink hover:border-primary hover:text-primary"
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden className="text-primary" />
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
