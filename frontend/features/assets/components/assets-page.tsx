"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDay, formatMoney } from "@/shared/lib/format";
import { useAssets } from "../hooks/use-assets";
import { CATEGORIES, CATEGORY_LABELS, STATUS, STATUSES, type Asset, type AssetCategory, type AssetStatus } from "../types";
import { RegisterAssetDialog } from "./dialogs";

export function AssetsPage() {
  const router = useRouter();
  const canManage = usePermission("assets.manage");
  const list = useListState({ filters: { status: "", category: "" } });
  const assets = useAssets({
    ...list.query,
    status: (list.filters.status || undefined) as AssetStatus | undefined,
    category: (list.filters.category || undefined) as AssetCategory | undefined,
  });
  const [registering, setRegistering] = useState(false);

  const columns: Column<Asset>[] = [
    {
      key: "asset",
      header: "Asset",
      sortKey: "name",
      cell: (a) => (
        <span className="flex flex-col">
          <Link href={`/assets/${a.id}`} className="font-medium text-primary hover:underline">
            {a.name}
          </Link>
          <span className="font-mono text-caption text-ink-muted">{a.assetTag}</span>
        </span>
      ),
    },
    { key: "category", header: "Category", cell: (a) => CATEGORY_LABELS[a.category] },
    { key: "department", header: "Department", cell: (a) => a.department?.name ?? "—" },
    { key: "purchased", header: "Purchased", sortKey: "purchaseDate", cell: (a) => <span className="font-mono text-label">{formatDay(a.purchaseDate)}</span> },
    { key: "book", header: "Book value", cell: (a) => <span className="font-mono">{formatMoney(a.depreciation?.bookValuePaise ?? a.costPaise)}</span> },
    { key: "status", header: "Status", cell: (a) => <StatusPill tone={STATUS[a.status].tone}>{STATUS[a.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Asset register"
        description="Equipment and other assets, with warranty, AMC and book value."
        actions={
          canManage && (
            <Button onClick={() => setRegistering(true)}>
              <Plus size={18} aria-hidden /> Register asset
            </Button>
          )
        }
      />
      <DataTable
        caption="Assets"
        columns={columns}
        rows={assets.data?.data}
        rowKey={(a) => a.id}
        loading={assets.isPending}
        busy={assets.isPlaceholderData}
        error={assets.error?.message}
        emptyMessage="No asset matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find an asset" placeholder="Tag, name, serial number or model" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="asset-filter-status">
              <Select id="asset-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">All</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Category" htmlFor="asset-filter-category">
              <Select id="asset-filter-category" value={list.filters.category} onChange={(e) => list.setFilter("category", e.target.value)}>
                <option value="">All</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={assets.data && { ...assets.data.meta, onPageChange: list.setPage }}
      />
      {registering && (
        <RegisterAssetDialog
          onClose={(a) => {
            setRegistering(false);
            if (a) router.push(`/assets/${a.id}`);
          }}
        />
      )}
    </>
  );
}
