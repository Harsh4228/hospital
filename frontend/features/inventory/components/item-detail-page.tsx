"use client";

import { ArrowDownLeft, ArrowUpRight, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useItem } from "../hooks/use-inventory";
import { CATEGORY_LABELS, type InventoryBatch, type StockMovement } from "../types";
import { ItemDialog, StockLevel } from "./stock-page";

const DAY_MS = 86_400_000;

// An expiry date in words, so the warning does not depend on colour: expired is critical (it
// must not reach a patient), within 30 days is warning.
function Expiry({ date, today }: { date: string | null; today: string }) {
  if (!date) return <span className="text-ink-muted">No expiry</span>;
  const days = Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono">{formatDay(date)}</span>
      {days < 0 ? <StatusPill tone="critical">Expired</StatusPill> : days <= 30 ? <StatusPill tone="warning">{days === 0 ? "Expires today" : `${days} days left`}</StatusPill> : null}
    </span>
  );
}

export function ItemDetailPage({ itemId }: { itemId: string }) {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("inventory.items.manage");
  const item = useItem(itemId);
  const showLoading = useMinimumLoading(item.isPending);
  const [editing, setEditing] = useState(false);

  if (showLoading || item.isPending) return <PageSkeleton />;
  if (item.isError) {
    const missing = item.error instanceof ApiError && item.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Item not found" : "Item could not load"}>
        {missing ? "Go back to Stock and choose it again." : item.error.message}
      </Alert>
    );
  }

  const i = item.data;
  const today = todayIn(hospital.timezone);

  const batchColumns: Column<InventoryBatch>[] = [
    { key: "batch", header: "Batch", cell: (b) => (b.batchNumber ? <span className="font-mono">{b.batchNumber}</span> : <span className="text-ink-muted">—</span>) },
    { key: "expiry", header: "Expiry", cell: (b) => <Expiry date={b.expiryDate} today={today} /> },
    { key: "qty", header: "Quantity", numeric: true, cell: (b) => b.quantity.toLocaleString("en-IN") },
    { key: "received", header: "Received", cell: (b) => <span className="font-mono text-label">{formatDateTime(b.receivedAt, hospital.timezone)}</span> },
  ];

  const movementColumns: Column<StockMovement>[] = [
    { key: "at", header: "When", cell: (m) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(m.at, hospital.timezone)}</span> },
    {
      key: "type",
      header: "Change",
      cell: (m) =>
        m.type === "RECEIPT" ? (
          <span className="inline-flex items-center gap-1 font-medium text-success">
            <ArrowDownLeft size={16} aria-hidden /> Received
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 font-medium text-ink">
            <ArrowUpRight size={16} aria-hidden /> Issued
          </span>
        ),
    },
    { key: "qty", header: "Quantity", numeric: true, cell: (m) => `${m.quantity > 0 ? "+" : "−"}${Math.abs(m.quantity).toLocaleString("en-IN")}` },
    { key: "balance", header: "Balance", numeric: true, cell: (m) => m.balanceAfter.toLocaleString("en-IN") },
    {
      key: "ref",
      header: "Reference",
      cell: (m) => (
        <Link
          href={m.type === "RECEIPT" ? `/inventory/purchases/${m.referenceId}` : `/inventory/indents/${m.referenceId}`}
          className="font-mono text-primary hover:underline"
        >
          {m.referenceNumber}
        </Link>
      ),
    },
    { key: "dept", header: "Department", cell: (m) => m.department?.name ?? <span className="text-ink-muted">—</span> },
    { key: "by", header: "By", cell: (m) => m.by?.name ?? <span className="text-ink-muted">—</span> },
  ];

  return (
    <>
      <PageHeader
        title={i.name}
        description={`${CATEGORY_LABELS[i.category]} · ${i.code}`}
        actions={
          canManage && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={18} aria-hidden /> Edit item
            </Button>
          )
        }
      />
      {!i.isActive && (
        <Alert tone="info" title="Not in use">
          This item cannot be received or requested. Edit it and turn it back on to use it again.
        </Alert>
      )}
      <section aria-label="Stock at a glance" className="grid gap-4 sm:grid-cols-3">
        <StatCard label="In stock" value={<StockLevel item={i} />} meta={`Counted in ${i.unit}`} />
        <StatCard label="Reorder at" value={i.reorderLevel > 0 ? i.reorderLevel.toLocaleString("en-IN") : "—"} meta={i.reorderLevel > 0 ? "Warns at or below this" : "No warning set"} />
        <StatCard label="Batches" value={i.batches.length} meta="With stock left" />
      </section>
      <Card title="Batches in stock" description="Issued in this order: the earliest expiry first.">
        <DataTable caption="Batches in stock" columns={batchColumns} rows={i.batches} rowKey={(b) => b.id} emptyMessage="Nothing in stock. Record goods received to add some." />
      </Card>
      <Card title="Stock movements" description="The latest 30 changes, newest first.">
        <DataTable caption="Stock movements" columns={movementColumns} rows={i.movements} rowKey={(m) => m.id} emptyMessage="No stock has moved yet." />
      </Card>
      {canManage && <ItemDialog item={i} open={editing} onClose={() => setEditing(false)} />}
    </>
  );
}
