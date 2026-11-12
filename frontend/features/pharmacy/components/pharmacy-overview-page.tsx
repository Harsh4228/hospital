"use client";

import { AlarmClock, Pill, PackageSearch, Plus, ReceiptIndianRupee } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { CountUp } from "@/shared/components/count-up";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDate, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBatches, useMedicines, usePharmacyOverview } from "../hooks/use-pharmacy";
import type { PharmacyBatchSummary, PharmacyMedicineSummary } from "../types";
import { BatchStatus } from "./batch-status";

// Pharmacy at a glance: today's sales, what to order and what is about to expire.
export function PharmacyOverviewPage() {
  const { hospital } = useSessionInfo();
  const canDispense = usePermission("pharmacy.dispense");
  const overview = usePharmacyOverview();
  const lowStock = useMedicines({ lowStock: true, isActive: true, pageSize: 10 });
  const expiring = useBatches({ expiringDays: 30, inStock: true, pageSize: 10 });
  const o = overview.data;

  const lowColumns: Column<PharmacyMedicineSummary>[] = [
    {
      key: "medicine",
      header: "Medicine",
      cell: (m) => (
        <span>
          {m.name} <span className="font-mono text-caption text-ink-muted">{m.code}</span>
        </span>
      ),
    },
    {
      key: "stock",
      header: "In stock",
      numeric: true,
      cell: (m) => (
        <span className="font-mono">
          {m.quantityOnHand} <span className="font-sans text-caption text-ink-muted">/ reorder at {m.reorderLevel}</span>
        </span>
      ),
    },
  ];

  const expiringColumns: Column<PharmacyBatchSummary>[] = [
    { key: "medicine", header: "Medicine", cell: (b) => b.medicineName },
    { key: "batch", header: "Batch", cell: (b) => <span className="font-mono">{b.batchNumber}</span> },
    { key: "expiry", header: "Expires", cell: (b) => <span className="font-mono whitespace-nowrap">{formatDate(b.expiryDate, "UTC")}</span> },
    { key: "qty", header: "Quantity", numeric: true, cell: (b) => b.quantity },
    { key: "status", header: "Status", cell: (b) => <BatchStatus batch={b} /> },
  ];

  return (
    <>
      <PageHeader
        title="Pharmacy"
        description="Today's sales, what to order and what is about to expire"
        actions={
          canDispense && (
            <>
              <Link href="/pharmacy/dispense" className={buttonClass("secondary")}>
                Dispense prescriptions
              </Link>
              <Link href="/pharmacy/sales/new" className={buttonClass("primary")}>
                <Plus size={18} aria-hidden /> New counter sale
              </Link>
            </>
          )
        }
      />
      {overview.isError && (
        <Alert tone="critical" title="Overview could not load">
          {overview.error.message}
        </Alert>
      )}
      {o && o.expiredCount > 0 && (
        <Alert tone="critical" title={`${o.expiredCount} expired batch${o.expiredCount === 1 ? "" : "es"} still in stock`}>
          They can never be sold. Take them off the shelf so they cannot reach a patient.
        </Alert>
      )}
      <section aria-label="Pharmacy at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Sales today"
          icon={ReceiptIndianRupee}
          href="/pharmacy/sales"
          loading={overview.isPending}
          value={o ? formatMoney(o.todaySalesMinor, hospital.currency) : "—"}
          meta={o ? `${o.todaySalesCount} sale${o.todaySalesCount === 1 ? "" : "s"}` : undefined}
        />
        <StatCard
          label="Medicines"
          icon={Pill}
          href="/pharmacy/medicines"
          loading={overview.isPending}
          value={o ? <CountUp value={o.totalMedicines} /> : "—"}
          meta={o ? `Stock worth ${formatMoney(o.totalStockValueMinor, hospital.currency)} at cost` : undefined}
        />
        <StatCard
          label="Need to order"
          icon={PackageSearch}
          loading={overview.isPending}
          value={o ? <CountUp value={o.lowStockCount} /> : "—"}
          meta={o ? (o.lowStockCount === 0 ? "Everything above its reorder level" : "At or below their reorder level") : undefined}
        />
        <StatCard
          label="Expiring"
          icon={AlarmClock}
          href="/pharmacy/batches"
          loading={overview.isPending}
          value={o ? <CountUp value={o.nearExpiryCount} /> : "—"}
          meta={o ? `Batches within 30 days${o.expiredCount > 0 ? `, ${o.expiredCount} expired` : ""}` : undefined}
        />
      </section>
      <Card title="Need to order" description="Medicines at or below their reorder level.">
        <DataTable
          caption="Medicines to order"
          columns={lowColumns}
          rows={lowStock.data?.data}
          rowKey={(m) => m.id}
          loading={lowStock.isPending}
          error={lowStock.error?.message}
          emptyMessage="Nothing to order. Every medicine is above its reorder level."
        />
      </Card>
      <Card title="Expiring soon" description="Batches within 30 days, earliest first. Sales take them first.">
        <DataTable
          caption="Expiring batches"
          columns={expiringColumns}
          rows={expiring.data?.data}
          rowKey={(b) => b.id}
          loading={expiring.isPending}
          error={expiring.error?.message}
          emptyMessage="No batch expires within 30 days."
        />
      </Card>
    </>
  );
}
