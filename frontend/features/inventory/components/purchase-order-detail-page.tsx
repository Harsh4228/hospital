"use client";

import { CheckCircle2, PackagePlus, Pencil, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatDay, formatMoney, formatRate } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { usePurchaseOrder, usePurchaseOrderAction } from "../hooks/use-purchase-orders";
import { PO_STATUS, type PurchaseOrderLine } from "../po-types";

type Pending = "reject" | "cancel" | null;

export function PurchaseOrderDetailPage({ orderId }: { orderId: string }) {
  const { hospital, userId } = useSessionInfo();
  const canManage = usePermission("inventory.po.manage");
  const canApprove = usePermission("inventory.po.approve");
  const canReceive = usePermission("inventory.purchases.create");
  const order = usePurchaseOrder(orderId);
  const act = usePurchaseOrderAction(orderId);
  const [dialog, setDialog] = useState<Pending>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  if (order.isPending) return <PageSkeleton />;
  if (order.isError) {
    const missing = order.error instanceof ApiError && order.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Purchase order not found" : "Purchase order could not load"}>
        {missing ? "Go back to Purchase orders and choose it again." : order.error.message}
      </Alert>
    );
  }

  const o = order.data;
  const mine = o.createdBy?.id === userId;
  const run = (action: "submit" | "approve" | "reject" | "cancel", done: string, why?: string) =>
    act.mutate(
      { action, version: o.version, reason: why },
      {
        onSuccess: () => {
          setDialog(null);
          setReason("");
          toast(done);
        },
      },
    );

  const columns: Column<PurchaseOrderLine>[] = [
    { key: "item", header: "Item", cell: (l) => <span className="font-semibold">{l.item.name}</span> },
    { key: "ordered", header: "Ordered", numeric: true, cell: (l) => `${l.quantityOrdered} ${l.item.unit}` },
    { key: "received", header: "Received", numeric: true, cell: (l) => l.quantityReceived },
    { key: "open", header: "Still open", numeric: true, cell: (l) => l.quantityOpen },
    { key: "rate", header: "Unit rate", numeric: true, cell: (l) => formatMoney(l.unitRateMinor, hospital.currency) },
    { key: "tax", header: "Tax", numeric: true, cell: (l) => formatRate(l.taxRateBasisPoints) },
    { key: "total", header: "Line total", numeric: true, cell: (l) => formatMoney(l.lineTotalMinor, hospital.currency) },
  ];

  return (
    <>
      <PageHeader
        title={o.poNumber}
        description={`Purchase order to ${o.supplier.name}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={PO_STATUS[o.status].tone}>{PO_STATUS[o.status].label}</StatusPill>
            {canManage && o.status === "DRAFT" && (
              <>
                <Link href={`/inventory/purchase-orders/new?id=${o.id}`} className={buttonClass("secondary")}>
                  <Pencil size={18} aria-hidden /> Edit order
                </Link>
                <Button disabled={act.isPending} onClick={() => run("submit", `${o.poNumber} sent for approval`)}>
                  <Send size={18} aria-hidden /> Submit for approval
                </Button>
              </>
            )}
            {canApprove && o.status === "SUBMITTED" && !mine && (
              <>
                <Button disabled={act.isPending} onClick={() => run("approve", `${o.poNumber} approved`)}>
                  <CheckCircle2 size={18} aria-hidden /> Approve order
                </Button>
                <Button variant="secondary" onClick={() => setDialog("reject")}>
                  Reject order
                </Button>
              </>
            )}
            {canReceive && (o.status === "APPROVED" || o.status === "PARTIALLY_RECEIVED") && (
              <Link href={`/inventory/purchases/new?po=${o.id}`} className={buttonClass("primary")}>
                <PackagePlus size={18} aria-hidden /> Receive goods
              </Link>
            )}
            {canManage && (o.status === "DRAFT" || o.status === "SUBMITTED" || o.status === "APPROVED") && (
              <Button variant="secondary" onClick={() => setDialog("cancel")}>
                <XCircle size={18} aria-hidden /> Cancel order
              </Button>
            )}
          </div>
        }
      />
      {canApprove && o.status === "SUBMITTED" && mine && (
        <Alert tone="info" title="Waiting for another approver">
          You drafted this order, so someone else must approve or reject it.
        </Alert>
      )}
      {act.isError && (
        <Alert tone="critical" title="Not saved">
          {act.error.message}
        </Alert>
      )}
      {o.status === "REJECTED" && (
        <Alert tone="critical" title="Rejected">
          {o.rejectionReason}
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_2fr]">
        <Card title="Order">
          <DetailList>
            <DetailRow label="Supplier">{o.supplier.name}</DetailRow>
            <DetailRow label="Expected">{o.expectedDate && formatDay(o.expectedDate)}</DetailRow>
            <DetailRow label="Raised">
              <span className="font-mono">{formatDateTime(o.createdAt, hospital.timezone)}</span>
              {o.createdBy?.name && <span className="text-ink-muted"> by {o.createdBy.name}</span>}
            </DetailRow>
            {o.approvedAt && (
              <DetailRow label="Approved">
                <span className="font-mono">{formatDateTime(o.approvedAt, hospital.timezone)}</span>
                {o.approvedBy?.name && <span className="text-ink-muted"> by {o.approvedBy.name}</span>}
              </DetailRow>
            )}
            {o.cancelledAt && (
              <DetailRow label="Cancelled">
                <span className="font-mono">{formatDateTime(o.cancelledAt, hospital.timezone)}</span>
                {o.cancelReason && <span className="text-ink-muted"> ({o.cancelReason})</span>}
              </DetailRow>
            )}
            <DetailRow label="Before tax">{formatMoney(o.subtotalMinor, hospital.currency)}</DetailRow>
            <DetailRow label="Tax">{formatMoney(o.taxMinor, hospital.currency)}</DetailRow>
            <DetailRow label="Total">
              <span className="font-mono font-semibold">{formatMoney(o.totalMinor, hospital.currency)}</span>
            </DetailRow>
            <DetailRow label="Notes">{o.notes}</DetailRow>
            <DetailRow label="Goods received">
              {o.receipts.length > 0 &&
                o.receipts.map((r) => (
                  <Link key={r.id} href={`/inventory/purchases/${r.id}`} className="mr-2 font-mono text-primary hover:underline">
                    {r.purchaseNumber}
                  </Link>
                ))}
            </DetailRow>
          </DetailList>
        </Card>
        <Card title="Items">
          <DataTable caption="Items on this order" columns={columns} rows={o.lines} rowKey={(l) => l.id} />
        </Card>
      </div>

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog === "reject" ? `Reject ${o.poNumber}?` : `Cancel ${o.poNumber}?`}
        description={dialog === "reject" ? "The store will see your reason." : "Nothing has been received on it yet. A cancelled order cannot be reopened."}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Keep the order
            </Button>
            <Button
              variant="danger"
              disabled={act.isPending}
              onClick={() => {
                if (dialog === "reject") {
                  if (!reason.trim()) return setReasonError("Say why the order is rejected");
                  run("reject", `${o.poNumber} rejected`, reason.trim());
                } else {
                  run("cancel", `${o.poNumber} cancelled`, reason.trim() || undefined);
                }
              }}
            >
              {dialog === "reject" ? "Reject order" : "Cancel order"}
            </Button>
          </>
        }
      >
        <Field label={dialog === "reject" ? "Reason" : "Reason (optional)"} htmlFor="po-reason" required={dialog === "reject"} error={reasonError ?? undefined}>
          <Input
            id="po-reason"
            value={reason}
            invalid={!!reasonError}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError(null);
            }}
          />
        </Field>
      </Dialog>
    </>
  );
}
