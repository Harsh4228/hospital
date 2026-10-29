"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { useBills } from "../hooks/use-billing";
import { BILL_STATUSES, BILL_STATUS, type BillStatus } from "../types";
import { BillsTable } from "./bills-table";

export function BillsPage() {
  const canMake = usePermission("billing.bills.create");
  const list = useListState({ filters: { show: "" } });
  const show = list.filters.show;
  const bills = useBills({
    ...list.query,
    status: BILL_STATUSES.includes(show as BillStatus) ? (show as BillStatus) : undefined,
    unpaid: show === "unpaid" ? true : undefined,
  });

  return (
    <>
      <PageHeader
        title="Bills"
        description="Every patient bill, newest first"
        actions={
          canMake && (
            <Link href="/billing/new" className={buttonClass("primary")}>
              <Plus size={18} aria-hidden /> New bill
            </Link>
          )
        }
      />
      <BillsTable
        caption="Bills"
        bills={bills.data?.data}
        showPatient
        loading={bills.isPending}
        busy={bills.isPlaceholderData}
        error={bills.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={bills.data && { ...bills.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || show ? "No bill matches." : "No bills yet. Start one from a patient's record or with New bill."}
        toolbar={
          <>
            <SearchInput label="Search bills" placeholder="Bill number" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Which bills" className="max-w-48" value={show} onChange={(e) => list.setFilter("show", e.target.value)}>
              <option value="">All bills</option>
              <option value="unpaid">With money due</option>
              {BILL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BILL_STATUS[s].label}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}
