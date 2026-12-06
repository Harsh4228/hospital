"use client";

import { Clock, Database, DatabaseBackup, Server } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { PageHeader } from "@/shared/components/page-header";
import { CardSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDateTime } from "@/shared/lib/format";
import { useSystemStatus } from "../hooks/use-sysadmin";
import { BACKUP_TYPE_LABELS, type BackupRun } from "../types";
import { BackupStatusPill, formatSize } from "./backups-page";

// 93784 -> "1 d 2 h 3 min"
export function formatUptime(seconds: number) {
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3_600);
  const m = Math.floor((seconds % 3_600) / 60);
  return [d ? `${d} d` : "", h ? `${h} h` : "", `${m} min`].filter(Boolean).join(" ");
}

// ABDM_ENABLED -> "ABDM", AI_FEATURES_ENABLED -> "AI features"
const switchLabel = (key: string) => {
  const words = key.replace(/_ENABLED$/, "").split("_");
  return words.map((w, i) => (w.length <= 4 ? w : i === 0 ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase())).join(" ");
};

function RunLine({ run, timezone }: { run: BackupRun | null; timezone: string }) {
  if (!run) return <span className="text-ink-muted">None recorded</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-mono">{formatDateTime(run.ranAt, timezone)}</span>
      <span>{BACKUP_TYPE_LABELS[run.type]}</span>
      <BackupStatusPill status={run.status} />
      {run.sizeMb !== null && <span className="font-mono text-ink-muted">{formatSize(run.sizeMb)}</span>}
    </span>
  );
}

export function SystemStatusPage() {
  const status = useSystemStatus();
  const s = status.data;

  return (
    <>
      <PageHeader
        title="System status"
        description="How the server, database and outside services are doing, and when the data was last backed up. Refreshes every minute."
        actions={
          <Link href="/sysadmin/backups" className={buttonClass("secondary")}>
            <DatabaseBackup size={18} aria-hidden /> Backup log
          </Link>
        }
      />
      {status.error && (
        <Alert tone="critical" title="Status not loaded">
          {status.error.message}
        </Alert>
      )}
      {s?.backups.stale && (
        <Alert tone="warning" title={s.backups.lastSuccessful ? `Last successful backup is more than ${s.backups.staleAfterHours} hours old` : "No successful backup recorded"}>
          Check the backup job, then record the run in the backup log.
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="App version" icon={Server} loading={status.isPending} value={s ? <span className="font-mono">{s.app.version}</span> : "—"} meta={s ? `Node ${s.app.node}, ${s.app.environment}` : undefined} />
        <StatCard label="Uptime" icon={Clock} loading={status.isPending} value={s ? formatUptime(s.app.uptimeSeconds) : "—"} meta={s ? `Server time ${formatDateTime(s.serverTime, s.timezone)}` : undefined} />
        <StatCard
          label="Database"
          icon={Database}
          loading={status.isPending}
          value={s ? <StatusPill tone={s.database.reachable ? "success" : "critical"}>{s.database.reachable ? "Reachable" : "Unreachable"}</StatusPill> : "—"}
          meta={s?.database.latencyMs != null ? `${s.database.latencyMs} ms to answer` : undefined}
        />
        <StatCard
          label="Last backup"
          icon={DatabaseBackup}
          loading={status.isPending}
          value={s ? <StatusPill tone={s.backups.stale ? "warning" : "success"}>{s.backups.stale ? "Overdue" : "Up to date"}</StatusPill> : "—"}
          meta={s?.backups.lastSuccessful ? formatDateTime(s.backups.lastSuccessful.ranAt, s.timezone) : "None recorded"}
        />
      </div>
      {status.isPending ? (
        <CardSkeleton rows={6} />
      ) : (
        s && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Server">
              <DetailList>
                <DetailRow label="Hospital time zone">
                  <span className="font-mono">{s.timezone}</span>
                </DetailRow>
                <DetailRow label="Last migration">
                  {s.lastMigration && (
                    <span className="flex flex-col">
                      <span className="font-mono">{s.lastMigration.name}</span>
                      <span className="text-caption text-ink-muted">Applied {formatDateTime(s.lastMigration.appliedAt, s.timezone)}</span>
                    </span>
                  )}
                </DetailRow>
                <DetailRow label="Redis">
                  {s.redis.configured ? (
                    <StatusPill tone={s.redis.reachable ? "success" : "critical"}>{s.redis.reachable ? "Reachable" : "Unreachable"}</StatusPill>
                  ) : (
                    <StatusPill tone="neutral">Not configured</StatusPill>
                  )}
                </DetailRow>
                <DetailRow label="Last successful backup">
                  <RunLine run={s.backups.lastSuccessful} timezone={s.timezone} />
                </DetailRow>
                <DetailRow label="Last restore test">
                  <RunLine run={s.backups.lastRestoreTest} timezone={s.timezone} />
                </DetailRow>
              </DetailList>
            </Card>
            <Card title="Outside services" description="Set in the server's environment. Every one is off until it is configured.">
              <DetailList>
                {s.switches.map((sw) => (
                  <DetailRow key={sw.key} label={switchLabel(sw.key)}>
                    <span className="flex items-center gap-2">
                      <StatusPill tone={sw.enabled ? "success" : "neutral"}>{sw.enabled ? "On" : "Off"}</StatusPill>
                      <span className="font-mono text-caption text-ink-muted">{sw.key}</span>
                    </span>
                  </DetailRow>
                ))}
              </DetailList>
            </Card>
          </div>
        )
      )}
    </>
  );
}
