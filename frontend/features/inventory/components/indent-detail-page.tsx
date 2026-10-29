"use client";

import { PackageCheck, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCancelIndent, useIndent, useIssueIndent } from "../hooks/use-inventory";
import { INDENT_STATUS, type IndentDetail } from "../types";

// The store's side of an indent: for each line, how much to hand over now. It starts at what
// is still to issue, capped at what is in stock, and the API checks both again on save.
function IssueForm({ indent }: { indent: IndentDetail }) {
  const issue = useIssueIndent(indent.id);
  const open = indent.lines.filter((l) => l.quantityRemaining > 0);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(open.map((l) => [l.id, String(Math.min(l.quantityRemaining, l.item.quantityOnHand))])),
  );
  const [problem, setProblem] = useState<string | null>(null);

  const submit = () => {
    const lines: { lineId: string; quantity: number }[] = [];
    for (const line of open) {
      const raw = (quantities[line.id] ?? "").trim() || "0";
      if (!/^\d+$/.test(raw)) return setProblem(`${line.item.name}: enter a whole number, or 0 to skip it for now.`);
      const quantity = Number(raw);
      if (quantity > line.quantityRemaining) return setProblem(`${line.item.name}: only ${line.quantityRemaining} ${line.item.unit} are still to issue.`);
      if (quantity > line.item.quantityOnHand) return setProblem(`${line.item.name}: only ${line.item.quantityOnHand} ${line.item.unit} in stock.`);
      lines.push({ lineId: line.id, quantity });
    }
    if (!lines.some((l) => l.quantity > 0)) return setProblem("Enter a quantity for at least one item.");
    setProblem(null);
    issue.mutate(
      { version: indent.version, lines },
      {
        onSuccess: (updated) => toast(updated.status === "ISSUED" ? `${updated.indentNumber} fully issued` : `Items issued on ${updated.indentNumber}`),
        onError: (error) => setProblem(error instanceof ApiError ? error.message : "Not issued. Try again."),
      },
    );
  };

  return (
    <Card title="Issue items" description="Hand over what is in stock now; the rest can follow after the next delivery.">
      {problem && (
        <Alert tone="critical" title="Not issued">
          {problem}
        </Alert>
      )}
      <ul className="flex flex-col divide-y divide-border">
        {open.map((line) => (
          <li key={line.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{line.item.name}</span>
              <span className="block text-label text-ink-muted">
                {line.quantityRemaining} {line.item.unit} still to issue ·{" "}
                <span className={line.item.quantityOnHand < line.quantityRemaining ? "font-semibold text-warning" : ""}>
                  {line.item.quantityOnHand} in stock
                </span>
              </span>
            </span>
            <label className="flex items-center gap-2 text-label text-ink-muted">
              Issue now
              <input
                inputMode="numeric"
                aria-label={`Quantity of ${line.item.name} to issue now`}
                value={quantities[line.id] ?? ""}
                onChange={(e) => setQuantities((q) => ({ ...q, [line.id]: e.target.value }))}
                className="h-10 w-24 rounded-sm border border-border-strong bg-surface px-3 text-right font-mono text-body text-ink"
              />
              {line.item.unit}
            </label>
          </li>
        ))}
      </ul>
      <div>
        <Button onClick={submit} disabled={issue.isPending}>
          <PackageCheck size={18} aria-hidden /> {issue.isPending ? "Issuing…" : "Issue items"}
        </Button>
      </div>
    </Card>
  );
}

export function IndentDetailPage({ indentId }: { indentId: string }) {
  const { hospital, userId } = useSessionInfo();
  const canIssue = usePermission("inventory.indents.issue");
  const canRaise = usePermission("inventory.indents.create");
  const indent = useIndent(indentId);
  const cancel = useCancelIndent(indentId);
  const showLoading = useMinimumLoading(indent.isPending);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (showLoading || indent.isPending) return <PageSkeleton />;
  if (indent.isError) {
    const missing = indent.error instanceof ApiError && indent.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Indent not found" : "Indent could not load"}>
        {missing ? "Go back to Indents and choose it again." : indent.error.message}
      </Alert>
    );
  }

  const i = indent.data;
  const isOpen = i.status === "REQUESTED" || i.status === "PARTLY_ISSUED";
  const mayCancel = isOpen && (canIssue || (canRaise && i.requestedBy === userId));

  return (
    <>
      <PageHeader
        title={i.indentNumber}
        description={`For ${i.department.name ?? "a department"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={INDENT_STATUS[i.status].tone}>{INDENT_STATUS[i.status].label}</StatusPill>
            {mayCancel && (
              <Button variant="secondary" onClick={() => setConfirmCancel(true)}>
                <XCircle size={18} aria-hidden /> Cancel indent
              </Button>
            )}
          </div>
        }
      />
      {cancel.isError && (
        <Alert tone="critical" title="Not cancelled">
          {cancel.error.message}
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_2fr]">
        <Card title="Request">
          <DetailList>
            <DetailRow label="Department">{i.department.name}</DetailRow>
            <DetailRow label="Requested by">{i.requestedByName}</DetailRow>
            <DetailRow label="Requested">
              <span className="font-mono">{formatDateTime(i.requestedAt, hospital.timezone)}</span>
            </DetailRow>
            <DetailRow label="Last issued">{i.lastIssuedAt && <span className="font-mono">{formatDateTime(i.lastIssuedAt, hospital.timezone)}</span>}</DetailRow>
            {i.cancelledAt && (
              <DetailRow label="Cancelled">
                <span className="font-mono">{formatDateTime(i.cancelledAt, hospital.timezone)}</span>
              </DetailRow>
            )}
            <DetailRow label="Note">{i.note}</DetailRow>
          </DetailList>
        </Card>
        <Card title="Items">
          <div className="overflow-x-auto rounded-sm border border-border">
            <table className="w-full border-collapse text-[14px] leading-5">
              <caption className="sr-only">Items on this indent</caption>
              <thead>
                <tr>
                  {["Item", "Asked for", "Issued", "Still to issue"].map((h, n) => (
                    <th key={h} scope="col" className={`border-b border-border bg-surface-sunken px-3 py-2 text-label font-medium text-ink-muted ${n ? "text-right" : "text-left"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {i.lines.map((l) => (
                  <tr key={l.id} className="border-b border-border last:border-b-0">
                    <td className="p-3">
                      <Link href={`/inventory/items/${l.item.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
                        {l.item.name}
                      </Link>
                    </td>
                    <td className="p-3 text-right font-mono">
                      {l.quantityRequested} <span className="font-sans text-label text-ink-muted">{l.item.unit}</span>
                    </td>
                    <td className="p-3 text-right font-mono">{l.quantityIssued}</td>
                    <td className="p-3 text-right font-mono">{isOpen ? l.quantityRemaining : <span className="font-sans text-ink-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      {canIssue && isOpen && <IssueForm key={i.version} indent={i} />}

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={`Cancel indent ${i.indentNumber}?`}
        description="Anything not issued yet will not be. What was already handed over stays issued."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
              Keep the indent
            </Button>
            <Button
              variant="danger"
              disabled={cancel.isPending}
              onClick={() =>
                cancel.mutate(i.version, {
                  onSuccess: () => {
                    setConfirmCancel(false);
                    toast(`Indent ${i.indentNumber} cancelled`);
                  },
                })
              }
            >
              Cancel indent
            </Button>
          </>
        }
      >
        <p>
          {i.department.name ?? "The department"} will need to raise a new indent for anything still needed.
        </p>
      </Dialog>
    </>
  );
}
