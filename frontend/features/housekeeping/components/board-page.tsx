"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useHousekeepingBoard, useMoveCleaningRequest } from "../hooks/use-housekeeping";
import { CLEANING_TYPE_LABELS, PRIORITY, STATUS, formatMinutes, type BoardRequest, type HousekeepingRequest } from "../types";
import { AssignDialog, CancelDialog, DoneDialog, NewRequestDialog } from "./request-dialogs";

type Open = { kind: "new" } | { kind: "assign" | "done" | "cancel"; request: HousekeepingRequest } | null;

function Actions({ r, onOpen }: { r: BoardRequest; onOpen: (o: Open) => void }) {
  const canManage = usePermission("housekeeping.manage");
  const canRequest = usePermission("housekeeping.request");
  const move = useMoveCleaningRequest();
  return (
    <div className="flex flex-wrap gap-2">
      {canManage && (r.status === "OPEN" || r.status === "ASSIGNED") && (
        <Button size="sm" variant="secondary" onClick={() => onOpen({ kind: "assign", request: r })}>
          {r.status === "OPEN" ? "Assign" : "Reassign"}
        </Button>
      )}
      {canManage && r.status === "ASSIGNED" && (
        <Button size="sm" disabled={move.isPending} onClick={() => move.mutate({ request: r, move: { kind: "start" } }, { onError: (e) => toast(e.message) })}>
          Start
        </Button>
      )}
      {canManage && r.status === "IN_PROGRESS" && (
        <Button size="sm" onClick={() => onOpen({ kind: "done", request: r })}>
          Mark done
        </Button>
      )}
      {canManage && r.status === "DONE" && (
        <Button
          size="sm"
          disabled={move.isPending}
          onClick={() =>
            move.mutate(
              { request: r, move: { kind: "verify" } },
              { onSuccess: (v) => toast("bedFreed" in v && v.bedFreed ? `Verified; bed ${r.bed?.code} is free` : "Cleaning verified"), onError: (e) => toast(e.message) },
            )
          }
        >
          Verify
        </Button>
      )}
      {(canManage || canRequest) && r.status !== "DONE" && (
        <Button size="sm" variant="ghost" onClick={() => onOpen({ kind: "cancel", request: r })}>
          Cancel
        </Button>
      )}
    </div>
  );
}

export function HousekeepingBoardPage() {
  const { hospital } = useSessionInfo();
  const board = useHousekeepingBoard();
  const canRequest = usePermission("housekeeping.request");
  const canManage = usePermission("housekeeping.manage");
  const canRaise = canRequest || canManage;
  const [open, setOpen] = useState<Open>(null);
  const b = board.data;
  return (
    <>
      <PageHeader
        title="Housekeeping"
        description="Cleaning requests by area, oldest first."
        actions={
          <>
            <Link className="text-primary underline" href="/housekeeping/requests">
              All requests
            </Link>
            {canRaise && (
              <Button onClick={() => setOpen({ kind: "new" })}>
                <Plus size={18} aria-hidden /> Request cleaning
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <StatCard label="Open" value={b?.counts.open ?? 0} loading={board.isPending} />
        <StatCard label="Assigned" value={b?.counts.assigned ?? 0} loading={board.isPending} />
        <StatCard label="In progress" value={b?.counts.inProgress ?? 0} loading={board.isPending} />
        <StatCard label="To verify" value={b?.counts.done ?? 0} loading={board.isPending} />
        <StatCard
          label="Average turnaround"
          value={formatMinutes(b?.turnaround.averageMinutes ?? null)}
          meta={`Request to verified, ${b?.turnaround.verifiedLast7Days ?? 0} in the last 7 days`}
          loading={board.isPending}
        />
      </div>
      {board.error && (
        <Alert tone="critical" title="Board not loaded">
          {board.error.message}
        </Alert>
      )}
      {board.isPending ? (
        <ContentSkeleton />
      ) : b && b.areas.length === 0 ? (
        <p className="text-ink-muted">Nothing to clean right now.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {b?.areas.map((a) => (
            <Card key={a.area} title={a.area} description={`${a.requests.length} on the board`}>
              <ul className="flex flex-col divide-y divide-border">
                {a.requests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="min-w-24 font-mono font-semibold">{r.bed?.code ?? r.area}</span>
                    <span>{CLEANING_TYPE_LABELS[r.cleaningType]}</span>
                    <StatusPill tone={PRIORITY[r.priority].tone}>{PRIORITY[r.priority].label}</StatusPill>
                    <StatusPill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusPill>
                    <span className="text-label text-ink-muted">
                      {r.assignedStaff ? `With ${r.assignedStaff.name ?? "staff"}` : "Not assigned"} · asked <span className="font-mono">{formatDateTime(r.createdAt, hospital.timezone)}</span>, waiting{" "}
                      <span className="font-mono">{formatMinutes(r.waitingMinutes)}</span>
                    </span>
                    {r.note && <span className="text-label">{r.note}</span>}
                    <div className="ml-auto">
                      <Actions r={r} onOpen={setOpen} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      {open?.kind === "new" && <NewRequestDialog onClose={() => setOpen(null)} />}
      {open?.kind === "assign" && <AssignDialog request={open.request} onClose={() => setOpen(null)} />}
      {open?.kind === "done" && <DoneDialog request={open.request} onClose={() => setOpen(null)} />}
      {open?.kind === "cancel" && <CancelDialog request={open.request} onClose={() => setOpen(null)} />}
    </>
  );
}
