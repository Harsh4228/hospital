"use client";

import { ArrowDownLeft, ArrowUpRight, ClipboardCheck, MinusCircle, Pencil, PlusCircle, Trash2, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useItem, useRemoveItem, useWriteOffExpired } from "../hooks/use-inventory";
import { CATEGORY_LABELS, REASON_LABELS, type InventoryBatch, type InventoryItemDetail, type StockMovement } from "../types";
import { AdjustStockDialog, type AdjustMode } from "./adjust-stock-dialog";
import { daysUntil, Expiry } from "./expiry";
import { ItemDialog, StockLevel } from "./stock-page";

const REFERENCE_HREF: Record<StockMovement["type"], ((id: string) => string) | null> = {
  RECEIPT: (id) => `/inventory/purchases/${id}`,
  ISSUE: (id) => `/inventory/indents/${id}`,
  // Adjustments have no page of their own; the number is enough to find them in the audit log.
  ADJUSTMENT: null,
};

function Change({ movement }: { movement: StockMovement }) {
  if (movement.type === "RECEIPT") {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-success">
        <ArrowDownLeft size={16} aria-hidden /> Received
      </span>
    );
  }
  if (movement.type === "ISSUE") {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-ink">
        <ArrowUpRight size={16} aria-hidden /> Issued
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex items-center gap-1 font-medium text-ink">
        <Wrench size={16} aria-hidden /> Adjusted{movement.reason ? `: ${REASON_LABELS[movement.reason].toLowerCase()}` : ""}
      </span>
      {movement.note && <span className="text-caption text-ink-muted">{movement.note}</span>}
    </span>
  );
}

// Writing off expired batches and removing the item both need a confirmation that says what
// will happen to the stock.
function ConfirmDialogs({
  item,
  confirm,
  onClose,
}: {
  item: InventoryItemDetail;
  confirm: "write-off" | "remove" | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const writeOff = useWriteOffExpired(item.id);
  const remove = useRemoveItem(item.id);
  const [note, setNote] = useState("");
  const today = todayIn(hospital.timezone);
  const expired = item.batches.filter((b) => b.expiryDate && daysUntil(b.expiryDate, today) < 0);
  const expiredUnits = expired.reduce((sum, b) => sum + b.quantity, 0);
  const pending = writeOff.isPending || remove.isPending;
  const error = writeOff.error ?? remove.error;

  const close = () => {
    setNote("");
    writeOff.reset();
    remove.reset();
    onClose();
  };

  return (
    <Dialog
      open={confirm !== null}
      onClose={close}
      title={confirm === "remove" ? `Remove ${item.name} from the store?` : `Write off expired ${item.name}?`}
      description={
        confirm === "remove"
          ? item.quantityOnHand > 0
            ? `The ${item.quantityOnHand} ${item.unit} still in stock are written off. The item leaves every list; its history stays.`
            : "The item leaves every list; its history stays."
          : `${expired.length} expired batch${expired.length === 1 ? "" : "es"} (${expiredUnits} ${item.unit}) leave stock in one adjustment.`
      }
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Keep it
          </Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              confirm === "remove"
                ? remove.mutate(
                    { version: item.version, note: note.trim() || null },
                    {
                      onSuccess: () => {
                        toast(`${item.name} removed from the store`);
                        router.push("/inventory/items");
                      },
                    },
                  )
                : writeOff.mutate(note.trim() || null, {
                    onSuccess: () => {
                      close();
                      toast(`Wrote off ${expiredUnits} ${item.unit} of expired ${item.name}`);
                    },
                  })
            }
          >
            {confirm === "remove" ? "Remove item" : "Write off expired stock"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <Alert tone="critical" title="Not done">
            {error.message}
          </Alert>
        )}
        <Field label="Reason (optional)" htmlFor="confirm-note" hint="Kept with the adjustment and in the audit log.">
          <Input id="confirm-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export function ItemDetailPage({ itemId }: { itemId: string }) {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("inventory.items.manage");
  const canAdjust = usePermission("inventory.stock.adjust");
  const item = useItem(itemId);
  const showLoading = useMinimumLoading(item.isPending);
  const [editing, setEditing] = useState(false);
  const [adjusting, setAdjusting] = useState<AdjustMode | null>(null);
  const [confirm, setConfirm] = useState<"write-off" | "remove" | null>(null);

  if (showLoading || item.isPending) return <PageSkeleton />;
  if (item.isError) {
    const missing = item.error instanceof ApiError && item.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Item not found" : "Item could not load"}>
        {missing ? "It may have been removed from the store. Go back to Items." : item.error.message}
      </Alert>
    );
  }

  const i = item.data;
  const today = todayIn(hospital.timezone);
  const hasExpired = i.batches.some((b) => b.expiryDate && daysUntil(b.expiryDate, today) < 0);
  const value = i.batches.reduce((sum, b) => sum + b.quantity * b.unitCostMinor, 0);

  const batchColumns: Column<InventoryBatch>[] = [
    { key: "batch", header: "Batch", cell: (b) => (b.batchNumber ? <span className="font-mono">{b.batchNumber}</span> : <span className="text-ink-muted">—</span>) },
    { key: "expiry", header: "Expiry", cell: (b) => <Expiry date={b.expiryDate} today={today} /> },
    { key: "location", header: "Kept in", cell: (b) => b.location?.name ?? <span className="text-ink-muted">—</span> },
    { key: "qty", header: "Quantity", numeric: true, cell: (b) => b.quantity.toLocaleString("en-IN") },
    { key: "value", header: "Value", numeric: true, cell: (b) => formatMoney(b.quantity * b.unitCostMinor, hospital.currency) },
    { key: "received", header: "Received", cell: (b) => <span className="font-mono text-label">{formatDateTime(b.receivedAt, hospital.timezone)}</span> },
  ];

  const movementColumns: Column<StockMovement>[] = [
    { key: "at", header: "When", cell: (m) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(m.at, hospital.timezone)}</span> },
    { key: "type", header: "Change", cell: (m) => <Change movement={m} /> },
    { key: "qty", header: "Quantity", numeric: true, cell: (m) => `${m.quantity > 0 ? "+" : "−"}${Math.abs(m.quantity).toLocaleString("en-IN")}` },
    { key: "balance", header: "Balance", numeric: true, cell: (m) => m.balanceAfter.toLocaleString("en-IN") },
    {
      key: "ref",
      header: "Reference",
      cell: (m) => {
        const href = REFERENCE_HREF[m.type];
        return href ? (
          <Link href={href(m.referenceId)} className="font-mono text-primary hover:underline">
            {m.referenceNumber}
          </Link>
        ) : (
          <span className="font-mono">{m.referenceNumber}</span>
        );
      },
    },
    { key: "dept", header: "Department", cell: (m) => m.department?.name ?? <span className="text-ink-muted">—</span> },
    { key: "by", header: "By", cell: (m) => m.by?.name ?? <span className="text-ink-muted">—</span> },
  ];

  return (
    <>
      <PageHeader
        title={i.name}
        description={`${CATEGORY_LABELS[i.category]} · ${i.code}${i.location ? ` · kept in ${i.location.name}` : ""}`}
        actions={
          canManage && (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil size={18} aria-hidden /> Edit item
              </Button>
              <Button variant="ghost" onClick={() => setConfirm("remove")}>
                <Trash2 size={18} aria-hidden /> Remove item
              </Button>
            </>
          )
        }
      />
      {!i.isActive && (
        <Alert tone="info" title="Not in use">
          This item cannot be received or requested. Edit it and turn it back on to use it again.
        </Alert>
      )}
      {hasExpired && (
        <Alert tone="critical" title="Expired stock on the shelf">
          Some batches below are past their expiry. Take them off the shelf{canAdjust ? " and write them off" : ""} so they cannot reach a patient.
        </Alert>
      )}
      <section aria-label="Stock at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="In stock" value={<StockLevel item={i} />} meta={`Counted in ${i.unit}`} />
        <StatCard label="Value at cost" value={formatMoney(value, hospital.currency)} meta={`${i.batches.length} batch${i.batches.length === 1 ? "" : "es"}`} />
        <StatCard label="Reorder at" value={i.reorderLevel > 0 ? i.reorderLevel.toLocaleString("en-IN") : "—"} meta={i.reorderLevel > 0 ? "Warns at or below this" : "No warning set"} />
        <StatCard
          label="Usually order"
          value={i.reorderQuantity > 0 ? i.reorderQuantity.toLocaleString("en-IN") : "—"}
          meta={i.preferredSupplier ? `From ${i.preferredSupplier.name}` : "No preferred supplier"}
        />
      </section>
      {canAdjust && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!i.isActive} onClick={() => setAdjusting("ADD")}>
            <PlusCircle size={18} aria-hidden /> Add stock
          </Button>
          <Button variant="secondary" disabled={i.quantityOnHand === 0} onClick={() => setAdjusting("REMOVE")}>
            <MinusCircle size={18} aria-hidden /> Remove stock
          </Button>
          <Button variant="secondary" onClick={() => setAdjusting("COUNT")}>
            <ClipboardCheck size={18} aria-hidden /> Correct a count
          </Button>
          {hasExpired && (
            <Button variant="danger" onClick={() => setConfirm("write-off")}>
              <Trash2 size={18} aria-hidden /> Write off expired
            </Button>
          )}
        </div>
      )}
      <Card title="Batches in stock" description="Issued in this order: the earliest expiry first.">
        <DataTable caption="Batches in stock" columns={batchColumns} rows={i.batches} rowKey={(b) => b.id} emptyMessage="Nothing in stock. Record goods received, or add stock by hand." />
      </Card>
      <Card title="Stock movements" description="The latest 30 changes, newest first.">
        <DataTable caption="Stock movements" columns={movementColumns} rows={i.movements} rowKey={(m) => m.id} emptyMessage="No stock has moved yet." />
      </Card>
      {canManage && <ItemDialog item={i} open={editing} onClose={() => setEditing(false)} />}
      {canAdjust && <AdjustStockDialog item={i} mode={adjusting} onClose={() => setAdjusting(null)} />}
      <ConfirmDialogs item={i} confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
