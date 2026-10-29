"use client";

import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatDay, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePurchase } from "../hooks/use-inventory";
import type { PurchaseLine } from "../types";

export function PurchaseDetailPage({ purchaseId }: { purchaseId: string }) {
  const { hospital } = useSessionInfo();
  const purchase = usePurchase(purchaseId);
  const showLoading = useMinimumLoading(purchase.isPending);

  if (showLoading || purchase.isPending) return <PageSkeleton />;
  if (purchase.isError) {
    const missing = purchase.error instanceof ApiError && purchase.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Goods received note not found" : "Goods received note could not load"}>
        {missing ? "Go back to Goods received and choose it again." : purchase.error.message}
      </Alert>
    );
  }

  const p = purchase.data;
  const columns: Column<PurchaseLine>[] = [
    {
      key: "item",
      header: "Item",
      cell: (l) => (
        <Link href={`/inventory/items/${l.item.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
          {l.item.name}
        </Link>
      ),
    },
    { key: "batch", header: "Batch", cell: (l) => (l.batchNumber ? <span className="font-mono">{l.batchNumber}</span> : <span className="text-ink-muted">—</span>) },
    { key: "expiry", header: "Expiry", cell: (l) => (l.expiryDate ? <span className="font-mono">{formatDay(l.expiryDate)}</span> : <span className="text-ink-muted">—</span>) },
    { key: "qty", header: "Quantity", numeric: true, cell: (l) => `${l.quantity.toLocaleString("en-IN")} ${l.item.unit}` },
    { key: "cost", header: "Unit cost", numeric: true, cell: (l) => formatMoney(l.unitCostMinor, hospital.currency) },
    { key: "total", header: "Line total", numeric: true, cell: (l) => formatMoney(l.lineTotalMinor, hospital.currency) },
  ];

  return (
    <>
      <PageHeader title={p.purchaseNumber} description={`Goods received from ${p.supplier.name}`} />
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card title="Delivery">
          <DetailList>
            <DetailRow label="Supplier">{p.supplier.name}</DetailRow>
            <DetailRow label="Supplier invoice">{p.supplierInvoiceNumber && <span className="font-mono">{p.supplierInvoiceNumber}</span>}</DetailRow>
            <DetailRow label="Invoice date">{p.invoiceDate && formatDay(p.invoiceDate)}</DetailRow>
            <DetailRow label="Received">
              <span className="font-mono">{formatDateTime(p.receivedAt, hospital.timezone)}</span>
              {p.receivedBy?.name && <span className="text-ink-muted"> by {p.receivedBy.name}</span>}
            </DetailRow>
            <DetailRow label="Total">
              <span className="font-mono font-semibold">{formatMoney(p.totalMinor, hospital.currency)}</span>
            </DetailRow>
            <DetailRow label="Note">{p.note}</DetailRow>
          </DetailList>
        </Card>
        <Card title="Items" description="Each line went into stock as its own batch.">
          <DataTable caption="Items received" columns={columns} rows={p.lines} rowKey={(l) => l.id} />
        </Card>
      </div>
    </>
  );
}
