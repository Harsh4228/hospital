"use client";

import { ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { NAVIGATION } from "@/shared/config/navigation";
import { EASE_OUT, SPRING_SOFT } from "@/shared/lib/motion";
import { useSessionInfo } from "@/shared/lib/session-context";

// ModuleDirectory: every module this user can open, grouped like the sidebar (Patients, Staff
// and access, Hospital setup), each with one line on what it is for. Links and descriptions come from
// shared/config/navigation.ts, so a new module appears here as soon as it is added there.
export function ModuleDirectory() {
  const { permissions } = useSessionInfo();
  const groups = NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.href !== "/dashboard" && (!item.permission || permissions.has(item.permission))),
  })).filter((group) => group.items.length > 0);

  return (
    <section aria-labelledby="module-directory-title" className="flex flex-col gap-4">
      <h2 id="module-directory-title" className="text-section-title">
        Go to
      </h2>
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-2">
          <h3 className="text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{group.label}</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.items.map((item, i) => {
              const Icon = item.icon;
              // Cards cascade in, then lift a little under the mouse and give on click.
              return (
                <motion.div
                  key={item.href}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, ease: EASE_OUT, delay: 0.2 + i * 0.04 }}
                  whileHover={{ y: -4, transition: SPRING_SOFT }}
                  whileTap={{ scale: 0.98 }}
                >
                <Link
                  href={item.href}
                  className="group flex h-full items-center gap-3 rounded-md border border-border bg-surface p-4 transition-[border-color,box-shadow] hover:border-primary hover:shadow-overlay"
                >
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                    <Icon size={20} strokeWidth={1.75} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold text-ink group-hover:text-primary">{item.label}</span>
                    <span className="text-label text-ink-muted">{item.description}</span>
                  </span>
                  <ChevronRight size={18} aria-hidden className="shrink-0 text-ink-muted transition-transform group-hover:translate-x-1 group-hover:text-primary" />
                </Link>
                </motion.div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
