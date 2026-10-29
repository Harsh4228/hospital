"use client";

import { Laptop, Smartphone } from "lucide-react";
import { Button } from "@/shared/components/button";
import { StatusPill } from "@/shared/components/status-pill";
import { describeDevice, formatDateTime } from "@/shared/lib/format";
import { SkeletonList } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { useSessionInfo } from "@/shared/lib/session-context";
import type { Session } from "../types";

interface SessionsListProps {
  sessions: Session[] | undefined;
  loading: boolean;
  onEnd?: (session: Session) => void;
  ending?: boolean;
  emptyMessage: string;
}

// Where an account is logged in: one row per device, newest activity first.
export function SessionsList({ sessions, loading, onEnd, ending, emptyMessage }: SessionsListProps) {
  const { hospital } = useSessionInfo();
  const showLoading = useMinimumLoading(loading);
  if (showLoading) return <SkeletonList rows={3} label="Loading sessions…" />;
  if (!sessions || sessions.length === 0) return <p className="text-ink-muted">{emptyMessage}</p>;

  return (
    <ul className="flex flex-col divide-y divide-border">
      {sessions.map((s) => {
        const mobile = /Android|iPhone|iPad/.test(s.userAgent ?? "");
        const Icon = mobile ? Smartphone : Laptop;
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
            <Icon size={20} aria-hidden className="text-ink-muted" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                {describeDevice(s.userAgent)}
                {s.current && <StatusPill tone="primary">This device</StatusPill>}
              </div>
              <div className="text-caption text-ink-muted">
                <span className="font-mono">{s.ip ?? "IP unknown"}</span> · logged in {formatDateTime(s.startedAt, hospital.timezone)} · last active{" "}
                {formatDateTime(s.lastActiveAt, hospital.timezone)}
              </div>
            </div>
            {onEnd && !s.current && (
              <Button variant="ghost" size="sm" disabled={ending} onClick={() => onEnd(s)}>
                Log out
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
