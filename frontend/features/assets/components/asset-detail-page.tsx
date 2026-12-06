"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { Alert } from "@/shared/components/alert";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, formatMoney } from "@/shared/lib/format";
import { assetsApi } from "../api/assets-api";
import { useAsset } from "../hooks/use-assets";
import { CATEGORY_LABELS, STATUS, type Breakdown, type Calibration, type PmSchedule, type PmVisit } from "../types";
import { BreakdownActions, breakdownColumns } from "./breakdowns-page";
import { AddScheduleDialog, AssignBreakdownDialog, CondemnAssetDialog, RecordCalibrationDialog, RecordVisitDialog, ReportBreakdownDialog, ResolveBreakdownDialog } from "./dialogs";
import { DueLabel } from "./maintenance-page";
import { useToday } from "./use-today";

type Open =
  | { kind: "condemn" }
  | { kind: "schedule" }
  | { kind: "visit"; schedule: PmSchedule }
  | { kind: "report" }
  | { kind: "assign"; breakdown: Breakdown }
  | { kind: "resolve"; breakdown: Breakdown }
  | { kind: "calibration" }
  | null;

export function AssetDetailPage({ assetId }: { assetId: string }) {
  const asset = useAsset(assetId);
  const today = useToday();
  const canManage = usePermission("assets.manage");
  const canReport = usePermission("assets.report");
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  if (asset.isPending) return <PageSkeleton />;
  if (asset.error) return <Alert tone="critical" title="Asset not loaded">{asset.error.message}</Alert>;
  const a = asset.data;
  const live = a.status !== "CONDEMNED";
  const d = a.depreciation;

  const scheduleColumns: Column<PmSchedule>[] = [
    { key: "title", header: "Maintenance", cell: (s) => `${s.title} (every ${s.frequencyDays} d)` },
    { key: "checks", header: "Checklist", cell: (s) => (s.checklist.length ? s.checklist.join(", ") : "—") },
    { key: "due", header: "Next due", cell: (s) => <span className="font-mono text-label">{formatDay(s.nextDueOn)}</span> },
    { key: "state", header: "", cell: (s) => <DueLabel schedule={s} /> },
  ];
  const visitColumns: Column<PmVisit>[] = [
    { key: "done", header: "Done on", cell: (v) => <span className="font-mono text-label">{formatDay(v.doneOn)}</span> },
    { key: "what", header: "Maintenance", cell: (v) => a.schedules.find((s) => s.id === v.scheduleId)?.title ?? "—" },
    { key: "checks", header: "Checks", cell: (v) => (v.results.length ? `${v.results.filter((r) => r.ok).length} of ${v.results.length} passed` : "—") },
    { key: "vendor", header: "Vendor", cell: (v) => v.vendor ?? "—" },
    { key: "cost", header: "Cost", cell: (v) => <span className="font-mono">{v.costPaise ? formatMoney(v.costPaise) : "—"}</span> },
  ];
  const calibrationColumns: Column<Calibration>[] = [
    { key: "on", header: "Calibrated", cell: (c) => <span className="font-mono text-label">{formatDay(c.calibratedOn)}</span> },
    { key: "due", header: "Next due", cell: (c) => <span className="font-mono text-label">{formatDay(c.dueOn)}</span> },
    { key: "result", header: "Result", cell: (c) => <StatusPill tone={c.result === "PASS" ? "success" : "warning"}>{c.result === "PASS" ? "Pass" : "Fail"}</StatusPill> },
    { key: "agency", header: "Agency", cell: (c) => c.agency ?? "—" },
    {
      key: "cert",
      header: "Certificate",
      cell: (c) =>
        c.certificate ? (
          <a href={assetsApi.certificateUrl(a.id, c.id)} target="_blank" rel="noreferrer" className="text-primary hover:underline">
            {c.certificateNumber ?? c.certificate.fileName}
          </a>
        ) : (
          (c.certificateNumber ?? "—")
        ),
    },
  ];
  const latestCalibration = a.calibrations[0];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`${a.name}`}
        description={`${a.assetTag} · ${CATEGORY_LABELS[a.category]}`}
        actions={
          <span className="flex flex-wrap gap-2">
            {canReport && live && (
              <Button variant="secondary" onClick={() => setOpen({ kind: "report" })}>
                Report breakdown
              </Button>
            )}
            {canManage && live && (
              <Button variant="danger" onClick={() => setOpen({ kind: "condemn" })}>
                Condemn asset
              </Button>
            )}
          </span>
        }
      />
      {!live && (
        <Alert tone="info" title={`Condemned on ${formatDay(a.condemnedAt?.slice(0, 10))}`}>
          {a.condemnReason}
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Details">
          <DetailList>
            <DetailRow label="Status">
              <StatusPill tone={STATUS[a.status].tone}>{STATUS[a.status].label}</StatusPill>
            </DetailRow>
            <DetailRow label="Make and model">{[a.make, a.model].filter(Boolean).join(" ")}</DetailRow>
            <DetailRow label="Serial number">{a.serialNumber && <span className="font-mono">{a.serialNumber}</span>}</DetailRow>
            <DetailRow label="Department">{a.department?.name}</DetailRow>
            <DetailRow label="Location">{a.location}</DetailRow>
            <DetailRow label="Supplier">{a.supplier}</DetailRow>
            <DetailRow label="Warranty ends">{a.warrantyEndsOn && `${formatDay(a.warrantyEndsOn)}${a.underWarranty ? " (in warranty)" : " (expired)"}`}</DetailRow>
            <DetailRow label="AMC ends">{a.amcEndsOn && `${formatDay(a.amcEndsOn)}${a.underAmc ? " (active)" : " (expired)"}`}</DetailRow>
          </DetailList>
        </Card>
        <Card title="Value" description="Straight-line depreciation from the purchase date.">
          <DetailList>
            <DetailRow label="Purchased">{formatDay(a.purchaseDate)}</DetailRow>
            <DetailRow label="Cost">
              <span className="font-mono">{formatMoney(a.costPaise)}</span>
            </DetailRow>
            <DetailRow label="Salvage value">
              <span className="font-mono">{formatMoney(a.salvagePaise)}</span>
            </DetailRow>
            <DetailRow label="Useful life">{a.usefulLifeYears && `${a.usefulLifeYears} years`}</DetailRow>
            {d ? (
              <>
                <DetailRow label="Per year">
                  <span className="font-mono">{formatMoney(d.annualPaise)}</span>
                </DetailRow>
                <DetailRow label="Depreciated so far">
                  <span className="font-mono">{formatMoney(d.accumulatedPaise)}</span> ({Math.round(d.lifeUsed * 100)}% of life)
                </DetailRow>
                <DetailRow label="Book value today">
                  <span className="font-mono font-semibold">{formatMoney(d.bookValuePaise)}</span>
                </DetailRow>
                <DetailRow label="Fully depreciated">{formatDay(d.fullyDepreciatedOn)}</DetailRow>
              </>
            ) : (
              <DetailRow label="Depreciation">Needs a purchase date and useful life</DetailRow>
            )}
          </DetailList>
        </Card>
      </div>

      <Card
        title="Preventive maintenance"
        action={
          canManage && live ? (
            <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "schedule" })}>
              Add schedule
            </Button>
          ) : undefined
        }
      >
        <DataTable
          caption="Maintenance schedules"
          columns={scheduleColumns}
          rows={a.schedules}
          rowKey={(s) => s.id}
          emptyMessage="No maintenance schedule."
          actions={(s) =>
            canManage && live && s.isActive ? (
              <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "visit", schedule: s })}>
                Record visit
              </Button>
            ) : null
          }
        />
        <DataTable caption="Maintenance visits" columns={visitColumns} rows={a.visits} rowKey={(v) => v.id} emptyMessage="No visit recorded yet." />
      </Card>

      <Card title="Breakdowns">
        <DataTable
          caption="Breakdowns of this asset"
          columns={breakdownColumns().filter((c) => c.key !== "asset")}
          rows={a.breakdowns}
          rowKey={(b) => b.id}
          emptyMessage="No breakdown reported."
          actions={(b) => (canManage ? <BreakdownActions breakdown={b} onAssign={() => setOpen({ kind: "assign", breakdown: b })} onResolve={() => setOpen({ kind: "resolve", breakdown: b })} /> : null)}
        />
      </Card>

      {a.category === "MEDICAL_EQUIPMENT" && (
        <Card
          title="Calibration"
          description={latestCalibration ? `Next due ${formatDay(latestCalibration.dueOn)}${latestCalibration.overdue ? " (overdue)" : ""}` : "Not calibrated yet."}
          action={
            canManage && live ? (
              <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: "calibration" })}>
                Record calibration
              </Button>
            ) : undefined
          }
        >
          <DataTable caption="Calibrations" columns={calibrationColumns} rows={a.calibrations} rowKey={(c) => c.id} emptyMessage="No calibration recorded." />
        </Card>
      )}

      {open?.kind === "condemn" && <CondemnAssetDialog asset={a} onClose={close} />}
      {open?.kind === "schedule" && <AddScheduleDialog asset={a} onClose={close} />}
      {open?.kind === "visit" && today && <RecordVisitDialog schedule={open.schedule} today={today} onClose={close} />}
      {open?.kind === "report" && <ReportBreakdownDialog asset={a} onClose={close} />}
      {open?.kind === "assign" && <AssignBreakdownDialog breakdown={open.breakdown} onClose={close} />}
      {open?.kind === "resolve" && <ResolveBreakdownDialog breakdown={open.breakdown} onClose={close} />}
      {open?.kind === "calibration" && today && <RecordCalibrationDialog asset={a} today={today} onClose={close} />}
    </div>
  );
}
