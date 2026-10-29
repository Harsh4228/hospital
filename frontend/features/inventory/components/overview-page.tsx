"use client";

import { AlarmClock, Boxes, PackageSearch, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { CountUp } from "@/shared/components/count-up";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useStockOverview } from "../hooks/use-inventory";
import { CATEGORY_LABELS, type StockOverview } from "../types";
import { Expiry, EXPIRY_WARNING_DAYS } from "./expiry";

type Category = StockOverview["byCategory"][number];
type Reorder = StockOverview["reorder"][number];
type Expiring = StockOverview["expiring"][number];

const itemLink = (item: { id: string; name: string; code: string }) => (
  <Link href={`/inventory/items/${item.id}`} className="font-semibold text-primary hover:underline">
    {item.name}
    <span className="ml-2 font-mono text-caption font-normal text-ink-muted">{item.code}</span>
  </Link>
);

// Stock value by category: one series, so one hue and no legend; the figures sit beside the
// bars in ink, and the title on each bar repeats them for hover.
function CategoryBars({ rows, currency }: { rows: Category[]; currency: string }) {
  const max = Math.max(...rows.map((r) => r.valueMinor), 1);
  return (
    <table className="w-full text-left">
      <caption className="sr-only">Stock value by category</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Category</th>
          <th scope="col">Value at cost</th>
          <th scope="col">Items</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const label = `${CATEGORY_LABELS[r.category]}: ${formatMoney(r.valueMinor, currency)}, ${r.items} item${r.items === 1 ? "" : "s"}, ${r.units.toLocaleString("en-IN")} units`;
          return (
            <tr key={r.category} className="align-middle" title={label}>
              <th scope="row" className="w-40 py-1.5 pr-3 text-label font-medium whitespace-nowrap">
                {CATEGORY_LABELS[r.category]}
              </th>
              <td className="py-1.5">
                <div className="flex items-center gap-3">
                  <div className="h-3 flex-1">
                    <div className="h-full rounded-r-[4px] bg-primary" style={{ width: `${Math.max((r.valueMinor / max) * 100, r.valueMinor > 0 ? 1 : 0)}%` }} />
                  </div>
                  <span className="w-32 text-right font-mono text-label">{formatMoney(r.valueMinor, currency)}</span>
                </div>
              </td>
              <td className="w-24 py-1.5 pl-3 text-right text-caption text-ink-muted">
                {r.items} item{r.items === 1 ? "" : "s"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// The store at a glance: what it holds, what to order and what is about to expire.
export function OverviewPage() {
  const { hospital } = useSessionInfo();
  const canReceive = usePermission("inventory.purchases.create");
  const overview = useStockOverview();
  const o = overview.data;
  const today = todayIn(hospital.timezone);

  const reorderColumns: Column<Reorder>[] = [
    { key: "item", header: "Item", cell: (r) => itemLink(r.item) },
    {
      key: "stock",
      header: "In stock",
      numeric: true,
      cell: (r) => (
        <span className="inline-flex items-center gap-1 font-mono">
          {r.item.quantityOnHand.toLocaleString("en-IN")}
          <span className="font-sans text-caption text-ink-muted">/ reorder at {r.reorderLevel.toLocaleString("en-IN")}</span>
        </span>
      ),
    },
    { key: "suggested", header: "Order", numeric: true, cell: (r) => <span className="font-mono">{r.suggestedQuantity.toLocaleString("en-IN")} <span className="font-sans text-caption text-ink-muted">{r.item.unit}</span></span> },
    { key: "supplier", header: "From", cell: (r) => r.preferredSupplier?.name ?? <span className="text-ink-muted">No preferred supplier</span> },
    {
      key: "cost",
      header: "About",
      numeric: true,
      cell: (r) => (r.estimatedCostMinor !== null ? <span className="font-mono">{formatMoney(r.estimatedCostMinor, hospital.currency)}</span> : <span className="text-ink-muted">No price yet</span>),
    },
  ];

  const expiringColumns: Column<Expiring>[] = [
    { key: "item", header: "Item", cell: (b) => itemLink(b.item) },
    { key: "batch", header: "Batch", cell: (b) => (b.batchNumber ? <span className="font-mono">{b.batchNumber}</span> : <span className="text-ink-muted">—</span>) },
    { key: "expiry", header: "Expiry", cell: (b) => <Expiry date={b.expiryDate} today={today} /> },
    { key: "location", header: "Kept in", cell: (b) => b.location?.name ?? <span className="text-ink-muted">—</span> },
    { key: "qty", header: "Quantity", numeric: true, cell: (b) => <span className="font-mono">{b.quantity.toLocaleString("en-IN")}</span> },
    { key: "value", header: "Value", numeric: true, cell: (b) => <span className="font-mono">{formatMoney(b.valueMinor, hospital.currency)}</span> },
  ];

  const estimatedTotal = o?.reorder.reduce((sum, r) => sum + (r.estimatedCostMinor ?? 0), 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Store overview"
        description="What the store holds, what to order and what is about to expire"
        actions={
          canReceive && (
            <Link href="/inventory/purchases/new" className={buttonClass("primary")}>
              <Plus size={18} aria-hidden /> Receive goods
            </Link>
          )
        }
      />
      {overview.isError && (
        <Alert tone="critical" title="Overview could not load">
          {overview.error.message}
        </Alert>
      )}
      {o && o.expired > 0 && (
        <Alert tone="critical" title={`${o.expired} expired batch${o.expired === 1 ? "" : "es"} still in stock`}>
          Take them off the shelf so they cannot reach a patient, then write them off from the item page.
        </Alert>
      )}
      <section aria-label="Store at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Stock value" icon={Wallet} loading={overview.isPending} value={o ? formatMoney(o.totals.valueMinor, hospital.currency) : "—"} meta="At the price each batch came in at" />
        <StatCard
          label="Items"
          icon={Boxes}
          href="/inventory/items"
          loading={overview.isPending}
          value={o ? <CountUp value={o.totals.items} /> : "—"}
          meta={o ? (o.outOfStock > 0 ? `${o.outOfStock} out of stock` : "None out of stock") : undefined}
        />
        <StatCard
          label="Need to order"
          icon={PackageSearch}
          loading={overview.isPending}
          value={o ? <CountUp value={o.needToOrder} /> : "—"}
          meta={o ? (o.needToOrder === 0 ? "Everything above its reorder level" : "At or below their reorder level") : undefined}
        />
        <StatCard
          label="Expiring"
          icon={AlarmClock}
          href="/inventory/batches"
          loading={overview.isPending}
          value={o ? <CountUp value={o.expiringSoon} /> : "—"}
          meta={o ? `Batches within ${EXPIRY_WARNING_DAYS} days${o.expired > 0 ? `, ${o.expired} expired` : ""}` : undefined}
        />
      </section>
      <Card
        title="Need to order"
        description={o && o.reorder.length > 0 ? `Suggested quantities bring each item back above its reorder level. About ${formatMoney(estimatedTotal, hospital.currency)} at the last prices paid.` : "Items at or below their reorder level."}
        action={
          canReceive && o && o.reorder.length > 0 ? (
            <Link href="/inventory/purchases/new" className={buttonClass("secondary", "sm")}>
              Receive goods
            </Link>
          ) : undefined
        }
      >
        <DataTable
          caption="Items to order"
          columns={reorderColumns}
          rows={o?.reorder}
          rowKey={(r) => r.item.id}
          loading={overview.isPending}
          emptyMessage="Nothing to order. Every item is above its reorder level."
        />
      </Card>
      <Card title="Expired and expiring soon" description={`Batches past expiry or within ${EXPIRY_WARNING_DAYS} days, earliest first. Issued first, so use them before they go out of date.`}>
        <DataTable
          caption="Expired and expiring batches"
          columns={expiringColumns}
          rows={o?.expiring}
          rowKey={(b) => b.id}
          loading={overview.isPending}
          emptyMessage={`No batch expires within ${EXPIRY_WARNING_DAYS} days.`}
        />
      </Card>
      {o && o.byCategory.length > 0 && (
        <Card title="Stock value by category" description="At cost, for items in stock.">
          <CategoryBars rows={o.byCategory} currency={hospital.currency} />
        </Card>
      )}
    </>
  );
}
