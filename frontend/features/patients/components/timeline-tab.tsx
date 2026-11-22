"use client";

import { Activity, BedDouble, ClipboardCheck, FileText, FlaskConical, LogOut, Pill, ReceiptText, UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useState, type ComponentType } from "react";
import { Alert } from "@/shared/components/alert";
import { formatDateTime } from "@/shared/lib/format";
import { SkeletonList } from "@/shared/components/skeleton";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useTimeline } from "../hooks/use-patients";
import type { TimelineEvent } from "../types";

const ICONS: Record<TimelineEvent["type"], typeof Activity> = {
  registered: UserPlus,
  vitals: Activity,
  document: FileText,
  visit: ClipboardCheck,
  lab: FlaskConical,
  admission: BedDouble,
  discharge: LogOut,
  bill: ReceiptText,
  medicines: Pill,
};

// Other features add their events to the timeline (OPD visits, lab orders, stays, bills). Each
// source is a component the page passes in: it loads that patient's records and reports them
// with onEvents (null while loading). It renders nothing itself, and reports nothing to a role
// that may not see those records. The patients feature never imports the others.
export interface TimelineSourceProps {
  patientId: string;
  onEvents: (events: TimelineEvent[] | null) => void;
}
export type TimelineSource = ComponentType<TimelineSourceProps>;

export function TimelineTab({ patientId, sources = [] }: { patientId: string; sources?: TimelineSource[] }) {
  const { hospital } = useSessionInfo();
  const timeline = useTimeline(patientId);
  // Events by source index; a source that has not reported yet is missing.
  const [fromSources, setFromSources] = useState<Record<number, TimelineEvent[] | null>>({});
  const report = useCallback((index: number, events: TimelineEvent[] | null) => setFromSources((all) => ({ ...all, [index]: events })), []);

  const waiting = sources.some((_, i) => fromSources[i] === null);
  const events = [...(timeline.data ?? []), ...Object.values(fromSources).flatMap((e) => e ?? [])].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="flex flex-col gap-3">
      {sources.map((Source, i) => (
        <SourceSlot key={i} index={i} Source={Source} patientId={patientId} report={report} />
      ))}
      {timeline.isError ? (
        <Alert tone="critical" title="Timeline could not load">
          {timeline.error.message}
        </Alert>
      ) : timeline.isPending ? (
        <SkeletonList rows={4} label="Loading timeline…" />
      ) : (
        <>
          <p className="text-label text-ink-muted">Everything recorded for this patient, newest first.</p>
          <ol className="relative flex flex-col gap-4 border-l border-border pl-6">
            {events.map((event, i) => {
              const Icon = ICONS[event.type] ?? Activity;
              return (
                <li key={`${event.type}-${event.at}-${i}`} className="relative">
                  <span className="absolute top-0.5 -left-[35px] grid size-6 place-items-center rounded-pill border border-border bg-surface text-primary">
                    <Icon size={14} aria-hidden />
                  </span>
                  <div className="font-mono text-caption text-ink-muted">{formatDateTime(event.at, hospital.timezone)}</div>
                  <div className="font-semibold">
                    {event.href ? (
                      <Link href={event.href} className="text-primary hover:underline">
                        {event.title}
                      </Link>
                    ) : (
                      event.title
                    )}
                  </div>
                  {event.detail && <div className="text-label">{event.detail}</div>}
                  {event.by && <div className="text-caption text-ink-muted">by {event.by}</div>}
                </li>
              );
            })}
          </ol>
          {waiting && <SkeletonList rows={2} label="Loading more of the timeline…" />}
        </>
      )}
    </div>
  );
}

// Binds one source to its index, so its reports land in the right place.
function SourceSlot({
  index,
  Source,
  patientId,
  report,
}: {
  index: number;
  Source: TimelineSource;
  patientId: string;
  report: (index: number, events: TimelineEvent[] | null) => void;
}) {
  const onEvents = useCallback((events: TimelineEvent[] | null) => report(index, events), [report, index]);
  return <Source patientId={patientId} onEvents={onEvents} />;
}
