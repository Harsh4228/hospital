"use client";

import { Activity, FileText, UserPlus } from "lucide-react";
import { Alert } from "@/shared/components/alert";
import { formatDateTime } from "@/shared/lib/format";
import { SkeletonList } from "@/shared/components/skeleton";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useTimeline } from "../hooks/use-patients";
import type { TimelineEvent } from "../types";

const ICONS: Record<TimelineEvent["type"], typeof Activity> = { registered: UserPlus, vitals: Activity, document: FileText };

export function TimelineTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const timeline = useTimeline(patientId);

  if (timeline.isPending) return <SkeletonList rows={4} label="Loading timeline…" />;
  if (timeline.isError) return <Alert tone="critical" title="Timeline could not load">{timeline.error.message}</Alert>;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-label text-ink-muted">Registration, vitals and documents. OPD visits, lab orders, medicines and bills are on their own tabs.</p>
      <ol className="relative flex flex-col gap-4 border-l border-border pl-6">
        {timeline.data.map((event, i) => {
          const Icon = ICONS[event.type];
          return (
            <li key={`${event.type}-${event.at}-${i}`} className="relative">
              <span className="absolute top-0.5 -left-[35px] grid size-6 place-items-center rounded-pill border border-border bg-surface text-primary">
                <Icon size={14} aria-hidden />
              </span>
              <div className="font-mono text-caption text-ink-muted">{formatDateTime(event.at, hospital.timezone)}</div>
              <div className="font-semibold">{event.title}</div>
              {event.detail && <div className="font-mono text-label">{event.detail}</div>}
              {event.by && <div className="text-caption text-ink-muted">by {event.by}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
