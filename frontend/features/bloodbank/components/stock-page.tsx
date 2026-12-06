"use client";

import { AlertTriangle, ClipboardList, Droplet, FlaskConical } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useBloodStock, usePendingDonations, useScreenDonation, useUnits } from "../hooks/use-bloodbank";
import {
  BLOOD_GROUPS,
  COMPONENT_LABELS,
  COMPONENT_SHORT,
  COMPONENTS,
  GROUP_LABELS,
  UNIT_STATUS,
  type BloodComponent,
  type BloodGroup,
  type BloodUnit,
  type UnitStatus,
} from "../types";
import { DiscardUnitDialog } from "./discard-unit-dialog";

// Units on hand: one row per blood group, one column per component.
function StockGrid() {
  const stock = useBloodStock();
  if (stock.isPending) return <ContentSkeleton />;
  if (stock.error) return <Alert tone="critical" title="Stock not loaded">{stock.error.message}</Alert>;
  const cell = (g: BloodGroup, c: BloodComponent) => stock.data.cells.find((x) => x.bloodGroup === g && x.component === c)!;
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full text-left">
        <caption className="sr-only">Units in stock by blood group and component</caption>
        <thead className="border-b border-border text-label text-ink-muted">
          <tr>
            <th scope="col" className="px-3 py-2">
              Group
            </th>
            {COMPONENTS.map((c) => (
              <th key={c} scope="col" className="px-3 py-2 text-right" title={COMPONENT_LABELS[c]}>
                {COMPONENT_SHORT[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {BLOOD_GROUPS.map((g) => (
            <tr key={g}>
              <th scope="row" className="px-3 py-2 font-mono font-semibold">
                {GROUP_LABELS[g]}
              </th>
              {COMPONENTS.map((c) => {
                const x = cell(g, c);
                return (
                  <td key={c} className="px-3 py-2 text-right align-top">
                    <span className={`font-mono ${x.available === 0 ? "text-ink-muted" : ""}`}>{x.available}</span>
                    {x.nearExpiry > 0 && <span className="block text-caption text-warning">{x.nearExpiry} near expiry</span>}
                    {x.expired > 0 && <span className="block text-caption text-critical">{x.expired} expired</span>}
                    {x.quarantine > 0 && <span className="block text-caption text-ink-muted">{x.quarantine} awaiting screening</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Donations whose screening result is not back: the bags wait in quarantine.
function PendingScreening() {
  const pending = usePendingDonations();
  const screen = useScreenDonation();
  const canScreen = usePermission("bloodbank.stock.manage");
  const { hospital } = useSessionInfo();
  if (!pending.data || pending.data.data.length === 0) return null;
  return (
    <Card title="Awaiting screening" description="Record the result to release the bags to stock, or discard them if reactive.">
      {screen.error && (
        <Alert tone="critical" title="Result not saved">
          {screen.error.message}
        </Alert>
      )}
      <ul className="flex flex-col divide-y divide-border">
        {pending.data.data.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="flex flex-col">
              <span>
                {d.donor.fullName} <span className="font-mono text-label text-ink-muted">{d.donor.donorNumber}</span>
              </span>
              <span className="text-caption text-ink-muted">
                <span className="font-mono">{formatDateTime(d.donatedAt, hospital.timezone)}</span> · {d.units.map((u) => `${u.bagNumber} ${COMPONENT_SHORT[u.component]}`).join(", ")}
              </span>
            </span>
            {canScreen && (
              <span className="flex gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={screen.isPending}
                  onClick={() => screen.mutate({ id: d.id, version: d.version, status: "NON_REACTIVE", note: null }, { onSuccess: () => toast("Bags released to stock") })}
                >
                  Non-reactive: release
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={screen.isPending}
                  onClick={() => screen.mutate({ id: d.id, version: d.version, status: "REACTIVE", note: null }, { onSuccess: () => toast("Bags discarded, donor withdrawn") })}
                >
                  Reactive: discard
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const STATUS_FILTERS: { value: UnitStatus | ""; label: string }[] = [
  { value: "AVAILABLE", label: "In stock" },
  { value: "QUARANTINE", label: "Awaiting screening" },
  { value: "ISSUED", label: "Issued" },
  { value: "DISCARDED", label: "Discarded" },
  { value: "", label: "All bags" },
];

function UnitsTable() {
  const { hospital } = useSessionInfo();
  const canDiscard = usePermission("bloodbank.stock.manage");
  const list = useListState({ filters: { status: "AVAILABLE", bloodGroup: "", component: "", nearExpiry: "" } });
  const units = useUnits({
    ...list.query,
    status: (list.filters.status || undefined) as UnitStatus | undefined,
    bloodGroup: (list.filters.bloodGroup || undefined) as BloodGroup | undefined,
    component: (list.filters.component || undefined) as BloodComponent | undefined,
    nearExpiry: list.filters.nearExpiry === "true" ? "true" : undefined,
  });
  const [discarding, setDiscarding] = useState<BloodUnit | null>(null);

  const columns: Column<BloodUnit>[] = [
    { key: "bag", header: "Bag", sortKey: "bagNumber", cell: (u) => <span className="font-mono">{u.bagNumber}</span> },
    { key: "group", header: "Group", cell: (u) => <span className="font-mono font-semibold">{GROUP_LABELS[u.bloodGroup]}</span> },
    { key: "component", header: "Component", cell: (u) => COMPONENT_LABELS[u.component] },
    { key: "volume", header: "ml", numeric: true, cell: (u) => u.volumeMl },
    {
      key: "expires",
      header: "Expires",
      sortKey: "expiresAt",
      cell: (u) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="font-mono text-label whitespace-nowrap">{formatDateTime(u.expiresAt, hospital.timezone)}</span>
          {u.expired && <StatusPill tone="critical">Expired</StatusPill>}
          {u.nearExpiry && <StatusPill tone="warning">Near expiry</StatusPill>}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (u) => (
        <span className="flex flex-col items-start gap-0.5">
          <StatusPill tone={UNIT_STATUS[u.status].tone}>{UNIT_STATUS[u.status].label}</StatusPill>
          {u.discardReason && <span className="text-caption text-ink-muted">{u.discardReason}</span>}
        </span>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Blood bags"
        columns={columns}
        rows={units.data?.data}
        rowKey={(u) => u.id}
        loading={units.isPending}
        busy={units.isPlaceholderData}
        error={units.error?.message}
        emptyMessage="No bag matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a bag" placeholder="Bag number" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="unit-status">
              <Select id="unit-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                {STATUS_FILTERS.map((f) => (
                  <option key={f.value || "all"} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Group" htmlFor="unit-group">
              <Select id="unit-group" value={list.filters.bloodGroup} onChange={(e) => list.setFilter("bloodGroup", e.target.value)}>
                <option value="">All groups</option>
                {BLOOD_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {GROUP_LABELS[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Component" htmlFor="unit-component">
              <Select id="unit-component" value={list.filters.component} onChange={(e) => list.setFilter("component", e.target.value)}>
                <option value="">All components</option>
                {COMPONENTS.map((c) => (
                  <option key={c} value={c}>
                    {COMPONENT_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Expiry" htmlFor="unit-expiry">
              <Select id="unit-expiry" value={list.filters.nearExpiry} onChange={(e) => list.setFilter("nearExpiry", e.target.value)}>
                <option value="">Any</option>
                <option value="true">Near expiry or expired</option>
              </Select>
            </Field>
          </div>
        }
        actions={(u) =>
          canDiscard && (u.status === "AVAILABLE" || u.status === "QUARANTINE") ? (
            <Button size="sm" variant={u.expired ? "secondary" : "ghost"} onClick={() => setDiscarding(u)}>
              Discard
            </Button>
          ) : null
        }
        pagination={units.data && { ...units.data.meta, onPageChange: list.setPage }}
      />
      {discarding && <DiscardUnitDialog unit={discarding} onClose={() => setDiscarding(null)} />}
    </>
  );
}

// The blood bank's home: what is on the shelf, what is about to expire, what waits for screening.
export function BloodStockPage() {
  const stock = useBloodStock();
  const t = stock.data?.totals;
  return (
    <>
      <PageHeader
        title="Blood stock"
        description="Bags on the shelf by group and component, first expiry first."
        actions={
          <>
            <Link href="/bloodbank/donors" className={buttonClass("secondary")}>
              Donors
            </Link>
            <Link href="/bloodbank/requests" className={buttonClass("primary")}>
              Blood requests
            </Link>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="In stock" value={t?.available ?? 0} meta="Screened, in date" icon={Droplet} loading={stock.isPending} />
        <StatCard label="Near expiry" value={t?.nearExpiry ?? 0} meta="Use these first" icon={AlertTriangle} loading={stock.isPending} />
        <StatCard label="Awaiting screening" value={t?.quarantine ?? 0} meta={t && t.expired > 0 ? `${t.expired} expired to discard` : "In quarantine"} icon={FlaskConical} loading={stock.isPending} />
        <StatCard label="Open requests" value={t?.openRequests ?? 0} meta="Waiting for cross-match or issue" icon={ClipboardList} href="/bloodbank/requests" loading={stock.isPending} />
      </div>
      <StockGrid />
      <PendingScreening />
      <UnitsTable />
    </>
  );
}
