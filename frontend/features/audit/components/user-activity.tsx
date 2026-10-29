"use client";

import Link from "next/link";
import { Card } from "@/shared/components/card";
import { formatDateTime } from "@/shared/lib/format";
import { SkeletonList } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useAuditLogs } from "../hooks/use-audit-logs";

// The latest things one user did (logins, records viewed or changed), from the audit log.
export function UserActivity({ userId }: { userId: string }) {
  const { hospital } = useSessionInfo();
  const logs = useAuditLogs({ page: 1, pageSize: 10, userId });
  const showLoading = useMinimumLoading(logs.isPending);

  return (
    <Card title="Recent activity" description="What this user did most recently, from the audit log.">
      {showLoading || logs.isPending ? (
        <SkeletonList rows={4} label="Loading activity…" />
      ) : logs.isError ? (
        <p className="text-critical">{logs.error.message}</p>
      ) : logs.data.data.length === 0 ? (
        <p className="text-ink-muted">No activity yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {logs.data.data.map((l) => (
            <li key={l.id} className="flex flex-wrap gap-x-3 py-2">
              <span className="w-36 shrink-0 font-mono text-caption text-ink-muted">{formatDateTime(l.occurredAt, hospital.timezone)}</span>
              <span className="min-w-0 flex-1">{l.summary ?? `${l.action} ${l.entity}`}</span>
            </li>
          ))}
        </ul>
      )}
      {logs.data && logs.data.meta.total > 10 && (
        <Link href="/settings/audit-log" className="text-label text-primary hover:underline">
          See all {logs.data.meta.total} entries in the audit log
        </Link>
      )}
    </Card>
  );
}
