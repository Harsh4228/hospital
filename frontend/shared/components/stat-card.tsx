"use client";

import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SPRING_SOFT } from "@/shared/lib/motion";
import { Skeleton } from "./skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";

// StatCard: one number a role checks many times a day, with one line of context under it
// (design system: at most four in a row). With `href` the whole card opens that page.
//
//   <StatCard label="Patients" value={1204} meta="Registered in total" icon={UsersRound} href="/patients" />
interface StatCardProps {
  label: string;
  value: ReactNode;
  meta?: ReactNode;
  icon?: LucideIcon;
  href?: string;
  loading?: boolean;
}

export function StatCard({ label, value, meta, icon: Icon, href, loading: pending }: StatCardProps) {
  const loading = useMinimumLoading(pending);
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{label}</span>
        {Icon && (
          <span aria-hidden className="grid size-8 place-items-center rounded-pill bg-primary-soft text-primary">
            <Icon size={18} strokeWidth={1.75} />
          </span>
        )}
      </div>
      {loading ? <Skeleton className="my-1 h-7 w-20" /> : <span className="font-mono text-[28px] leading-[34px] font-medium">{value}</span>}
      {/* While loading, the caption would describe data not yet here ("Nothing owed"). */}
      {meta && (loading ? <Skeleton className="my-0.5 h-3 w-32" /> : <span className="text-caption text-ink-muted">{meta}</span>)}
    </>
  );
  const frame = "flex flex-col gap-1 rounded-md border border-border bg-surface p-4";
  return href ? (
    <motion.div className="h-full" whileHover={{ y: -4, transition: SPRING_SOFT }} whileTap={{ scale: 0.98 }}>
      <Link href={href} className={`${frame} h-full transition-[border-color,box-shadow] hover:border-primary hover:shadow-overlay`}>
        {body}
      </Link>
    </motion.div>
  ) : (
    <div className={frame}>{body}</div>
  );
}
