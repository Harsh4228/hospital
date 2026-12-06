"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { formatDate, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useExpiryReport } from "../hooks/use-pharmacy";
import type { PharmacyExpiryRow } from "../types";

type Days = 30 | 60 | 90;
const DAYS: readonly Days[] = [30, 60, 90];
const daysOf = (v: string): Days => DAYS.find((d) => String(d) === v) ?? 30;

// Batches in stock expiring within 30, 60 or 90 days (expired ones too), valued at cost.
export function ExpiryReportPage() {
  const { hospital } = useSessionInfo();
  const canReturn = usePermission("pharmacy.supplier_returns.manage");
  const [days, setDays] = useState<Days>(30);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const report = useExpiryReport(days, page, term || undefined);
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const summary = report.data?.summary;

  const columns: Column<PharmacyExpiryRow>[] = [
    {
      key: "medicine",
      header: "Medicine",
      cell: (r) => (
        <span>
          {r.medicineName} <span className="font-mono text-caption text-ink-muted">{r.medicineCode}</span>
        </span>
      ),
    },
    { key: "batch", header: "Batch", cell: (r) => <span className="font-mono">{r.batchNumber}</span> },
    { key: "expiry", header: "Expires", cell: (r) => <span className="font-mono whitespace-nowrap">{formatDate(r.expiryDate, "UTC")}</span> },
    {
      key: "status",
      header: "Status",
      cell: (r) => (r.isExpired ? <StatusPill tone="critical">Expired</StatusPill> : <StatusPill tone="warning">In {r.daysToExpiry} days</StatusPill>),
    },
    { key: "qty", header: "In stock", numeric: true, cell: (r) => r.quantity },
    { key: "cost", header: "Unit cost", numeric: true, cell: (r) => money(r.unitCostMinor) },
    { key: "value", header: "Value at cost", numeric: true, cell: (r) => money(r.costValueMinor) },
  ];

  return (
    <>
      <PageHeader
        title="Expiry report"
        description={summary ? `Expiring by ${formatDate(summary.until, "UTC")}: ${money(summary.costValueMinor)} at cost, of which ${money(summary.expiredCostValueMinor)} already expired` : "Stock expiring soon, valued at cost"}
        actions={
          canReturn && (
            <Link href="/pharmacy/supplier-returns/new" className={buttonClass("secondary")}>
              Return stock to supplier
            </Link>
          )
        }
      />
      <DataTable
        caption="Batches expiring soon"
        columns={columns}
        rows={report.data?.data}
        rowKey={(r) => r.id}
        loading={report.isPending}
        busy={report.isPlaceholderData}
        error={report.error?.message}
        pagination={report.data && { ...report.data.meta, onPageChange: setPage }}
        emptyMessage="Nothing in stock expires in this window."
        toolbar={
          <>
            <SearchInput
              label="Search batches"
              placeholder="Medicine or batch number"
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
            />
            <Select
              aria-label="Expiring within"
              className="max-w-48"
              value={String(days)}
              onChange={(e) => {
                setDays(daysOf(e.target.value));
                setPage(1);
              }}
            >
              <option value="30">Within 30 days</option>
              <option value="60">Within 60 days</option>
              <option value="90">Within 90 days</option>
            </Select>
          </>
        }
      />
    </>
  );
}
