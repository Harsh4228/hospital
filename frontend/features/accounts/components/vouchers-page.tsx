"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDay, formatMoney } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useReverseVoucher, useVouchers } from "../hooks/use-accounts";
import { reverseSchema } from "../schemas/accounts-schemas";
import { TYPE_LABELS, VOUCHER_TYPES, type AccountVoucher, type VoucherType } from "../types";

export function ReverseVoucherDialog({ voucher, onClose }: { voucher: AccountVoucher; onClose: () => void }) {
  const reverse = useReverseVoucher();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const parsed = reverseSchema.safeParse({ reason });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    setError(null);
    reverse.mutate(
      { id: voucher.id, version: voucher.version, reason: parsed.data.reason },
      {
        onSuccess: (v) => {
          toast(`${voucher.voucherNumber} reversed by ${v.voucherNumber}`);
          onClose();
        },
        onError: (e) => setError(e.message),
      },
    );
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Reverse ${voucher.voucherNumber}`}
      description={`Posts a contra entry dated today for ${formatMoney(voucher.totalMinor)} with debits and credits swapped. The original stays on record.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} disabled={reverse.isPending}>
            Reverse voucher
          </Button>
        </>
      }
    >
      <Field label="Reason" htmlFor="reverse-reason" required error={error ?? undefined}>
        <Input id="reverse-reason" value={reason} invalid={!!error} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  );
}

function VoucherLines({ voucher }: { voucher: AccountVoucher }) {
  return (
    <ul className="flex flex-col text-caption">
      {voucher.lines.map((l) => (
        <li key={l.id} className="font-mono">
          {l.debitMinor > 0 ? `Dr ${l.ledgerName} ${formatMoney(l.debitMinor)}` : `Cr ${l.ledgerName} ${formatMoney(l.creditMinor)}`}
        </li>
      ))}
    </ul>
  );
}

export function VouchersPage() {
  const canManage = usePermission("accounts.vouchers.manage");
  const list = useListState({ filters: { type: "", from: "", to: "" } });
  const vouchers = useVouchers({
    ...list.query,
    type: (list.filters.type || undefined) as VoucherType | undefined,
    from: list.filters.from || undefined,
    to: list.filters.to || undefined,
  });
  const [reversing, setReversing] = useState<AccountVoucher | null>(null);

  const columns: Column<AccountVoucher>[] = [
    { key: "date", header: "Date", sortKey: "voucherDate", cell: (v) => <span className="font-mono">{formatDay(v.voucherDate)}</span> },
    {
      key: "number",
      header: "Voucher",
      sortKey: "voucherNumber",
      cell: (v) => (
        <span className="flex flex-col">
          <span className="font-mono font-medium">{v.voucherNumber}</span>
          <span className="text-caption text-ink-muted">{TYPE_LABELS[v.type]}</span>
        </span>
      ),
    },
    {
      key: "narration",
      header: "Narration",
      cell: (v) => (
        <span className="flex flex-col gap-1">
          <span>{v.narration}</span>
          <VoucherLines voucher={v} />
        </span>
      ),
    },
    { key: "total", header: "Amount", numeric: true, sortKey: "totalMinor", cell: (v) => <span className="font-mono">{formatMoney(v.totalMinor)}</span> },
    {
      key: "status",
      header: "Status",
      cell: (v) =>
        v.status === "REVERSED" ? (
          <span className="flex flex-col items-start gap-0.5">
            <StatusPill tone="neutral">Reversed</StatusPill>
            {v.reversedBy && <span className="font-mono text-caption text-ink-muted">by {v.reversedBy.voucherNumber}</span>}
          </span>
        ) : v.source === "REVERSAL" ? (
          <StatusPill tone="info">Reversal</StatusPill>
        ) : v.source === "DAY_END" ? (
          <StatusPill tone="success">Day-end</StatusPill>
        ) : (
          <StatusPill tone="success">Posted</StatusPill>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Vouchers"
        description="Every posting, newest first. A voucher is never edited: reverse it and post a new one."
        actions={
          canManage && (
            <Link href="/accounts/vouchers/new" className={buttonClass()}>
              <Plus size={18} aria-hidden /> Post voucher
            </Link>
          )
        }
      />
      <DataTable
        caption="Vouchers"
        columns={columns}
        rows={vouchers.data?.data}
        rowKey={(v) => v.id}
        loading={vouchers.isPending}
        busy={vouchers.isPlaceholderData}
        error={vouchers.error?.message}
        emptyMessage="No vouchers match."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a voucher" placeholder="Number or narration" value={list.search} onChange={list.setSearch} />
            <Field label="Type" htmlFor="voucher-filter-type">
              <Select id="voucher-filter-type" value={list.filters.type} onChange={(e) => list.setFilter("type", e.target.value)}>
                <option value="">All types</option>
                {VOUCHER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From" htmlFor="voucher-filter-from">
              <DatePicker id="voucher-filter-from" className="font-mono" value={list.filters.from} onChange={(e) => list.setFilter("from", e.target.value)} />
            </Field>
            <Field label="To" htmlFor="voucher-filter-to">
              <DatePicker id="voucher-filter-to" className="font-mono" value={list.filters.to} onChange={(e) => list.setFilter("to", e.target.value)} />
            </Field>
          </div>
        }
        actions={(v) =>
          canManage && v.status === "POSTED" && v.source !== "REVERSAL" ? (
            <Button size="sm" variant="secondary" onClick={() => setReversing(v)}>
              Reverse
            </Button>
          ) : null
        }
        pagination={vouchers.data && { ...vouchers.data.meta, onPageChange: list.setPage }}
      />
      {reversing && <ReverseVoucherDialog voucher={reversing} onClose={() => setReversing(null)} />}
    </>
  );
}
