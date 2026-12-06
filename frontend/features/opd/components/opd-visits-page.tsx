"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Checkbox, Field, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { useListState } from "@/shared/hooks/use-list-state";
import { todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useMakeVisitBill, useOpdVisits } from "../hooks/use-opd";
import type { OpdVisitStatus, OpdVisitSummary } from "../types";
import { OpdVisitsTable } from "./opd-visits-table";

export function OpdVisitsPage() {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const today = todayIn(hospital.timezone);

  const [date, setDate] = useState<string>(today);
  const [status, setStatus] = useState<OpdVisitStatus | "">("");
  const [toBill, setToBill] = useState(false);
  const [billError, setBillError] = useState<string | null>(null);
  const [makingBillId, setMakingBillId] = useState<string | null>(null);

  const list = useListState({
    sort: { key: "startedAt", direction: "desc" },
  });

  const query = {
    ...list.query,
    date: date || undefined,
    status: status || undefined,
    toBill: toBill || undefined,
  };

  const visits = useOpdVisits(query);
  const makeBill = useMakeVisitBill();

  const handleMakeBill = (v: OpdVisitSummary) => {
    setBillError(null);
    setMakingBillId(v.id);
    makeBill.mutate(
      { id: v.id, version: v.version },
      {
        onSuccess: (data) => {
          setMakingBillId(null);
          toast(`Draft bill created for visit ${v.visitNumber}`);
          router.push(`/billing/${data.billId}`);
        },
        onError: (err: unknown) => {
          setMakingBillId(null);
          const msg = err instanceof Error ? err.message : "Failed to make bill for this visit";
          setBillError(msg);
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="OPD visits"
        description="Outpatient consultations, prescriptions, test orders and bills"
      />

      {billError && (
        <Alert tone="critical" title="Could not make bill">
          {billError}
        </Alert>
      )}

      <div className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface p-3">
        <Field label="Date" htmlFor="opd-filter-date" className="w-auto">
          <DatePicker
            id="opd-filter-date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              list.setPage(1);
            }}
            className="w-40 font-mono"
          />
        </Field>
        {date && (
          <button
            type="button"
            onClick={() => {
              setDate("");
              list.setPage(1);
            }}
            className="mb-1 text-label text-primary hover:underline"
          >
            All dates
          </button>
        )}

        <Field label="Status" htmlFor="opd-filter-status" className="w-auto">
          <Select
            id="opd-filter-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as OpdVisitStatus | "");
              list.setPage(1);
            }}
            className="w-36"
          >
            <option value="">All statuses</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="COMPLETED">Completed</option>
          </Select>
        </Field>

        <div className="mb-2 flex items-center">
          <Checkbox
            id="opd-filter-tobill"
            checked={toBill}
            onChange={(e) => {
              setToBill(e.target.checked);
              list.setPage(1);
            }}
            label="Waiting for a bill"
          />
        </div>
      </div>

      <OpdVisitsTable
        visits={visits.data?.data}
        loading={visits.isPending}
        busy={visits.isFetching}
        error={visits.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        onMakeBill={handleMakeBill}
        makingBillId={makingBillId}
        pagination={visits.data && { ...visits.data.meta, onPageChange: list.setPage }}
      />
    </div>
  );
}
