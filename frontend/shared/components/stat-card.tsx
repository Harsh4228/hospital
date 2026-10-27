import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Skeleton } from "./skeleton";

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

export function StatCard({ label, value, meta, icon: Icon, href, loading }: StatCardProps) {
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
      {meta && <span className="text-caption text-ink-muted">{meta}</span>}
    </>
  );
  const frame = "flex flex-col gap-1 rounded-md border border-border bg-surface p-4";
  return href ? (
    <Link href={href} className={`${frame} transition-colors hover:border-primary`}>
      {body}
    </Link>
  ) : (
    <div className={frame}>{body}</div>
  );
}
