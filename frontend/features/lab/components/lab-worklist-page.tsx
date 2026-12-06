"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/shared/components/button";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/hooks/use-permission";
import { useLabOrders } from "../hooks/use-lab";
import { Select } from "@/shared/components/field";
import {
  LAB_ORDER_STATUSES,
  type LabOrderStatus,
  type LabOutsourceFilter,
} from "../types";
import { LabOrdersTable } from "./lab-orders-table";

export function LabWorklistPage() {
  const canCreate = usePermission("lab.orders.create");
  const canManageTests = usePermission("lab.tests.manage");
  const canManagePackages = usePermission("lab.packages.manage");

  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<LabOrderStatus | "ALL">("ALL");
  const [outsource, setOutsource] = useState<LabOutsourceFilter | "">("");

  const ordersQuery = useLabOrders({
    page,
    pageSize,
    search: search.trim() || undefined,
    status: status === "ALL" ? undefined : status,
    outsource: outsource || undefined,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lab worklist"
        description="Manage orders, sample collection, result entry, and verified reports."
        actions={
          <div className="flex items-center gap-2">
            {canManageTests && (
              <Link href="/lab/tests" className={buttonClass("secondary", "md")}>
                Test master
              </Link>
            )}
            {canManagePackages && (
              <Link href="/lab/packages" className={buttonClass("secondary", "md")}>
                Packages
              </Link>
            )}
            {canCreate && (
              <Link href="/lab/orders/new" className={buttonClass("primary", "md")}>
                Walk-in order
              </Link>
            )}
          </div>
        }
      />

      {/* Filters bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4">
        <div className="w-full sm:w-80">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Order number, patient name or MRN"
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setStatus("ALL");
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-label font-medium whitespace-nowrap transition-colors ${
              status === "ALL"
                ? "bg-primary text-on-primary"
                : "bg-surface-sunken text-ink-muted hover:bg-surface-sunken/80"
            }`}
          >
            All orders
          </button>
          {LAB_ORDER_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatus(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-full text-label font-medium whitespace-nowrap transition-colors ${
                status === st
                  ? "bg-primary text-on-primary"
                  : "bg-surface-sunken text-ink-muted hover:bg-surface-sunken/80"
              }`}
            >
              {st === "RESULT_ENTERED" ? "Results entered" : st === "COLLECTED" ? "Collected" : st.charAt(0) + st.slice(1).toLowerCase()}
            </button>
          ))}
          <label htmlFor="outsource-filter" className="sr-only">
            Outside lab
          </label>
          <Select
            id="outsource-filter"
            className="w-auto"
            value={outsource}
            onChange={(e) => {
              setOutsource(e.target.value as LabOutsourceFilter | "");
              setPage(1);
            }}
          >
            <option value="">Any lab</option>
            <option value="OUTSOURCED">At outside lab</option>
            <option value="OVERDUE">Outside lab overdue</option>
          </Select>
        </div>
      </div>

      <LabOrdersTable
        orders={ordersQuery.data?.data}
        loading={ordersQuery.isPending}
        error={ordersQuery.error?.message}
        pagination={{
          page,
          pageSize,
          total: ordersQuery.data?.meta.total ?? 0,
          onPageChange: setPage,
        }}
      />
    </div>
  );
}
