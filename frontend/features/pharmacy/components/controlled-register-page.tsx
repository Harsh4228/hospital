"use client";

import Link from "next/link";
import { useState } from "react";
import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDate, formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMedicines, useRegister } from "../hooks/use-pharmacy";
import { REGISTER_ENTRY_LABEL, type PharmacyRegisterEntry } from "../types";

export interface RegisterFilter {
  medicineId?: string;
  from?: string;
  to?: string;
}

const registerHref = (f: RegisterFilter, print = false) => {
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => Boolean(v)) as [string, string][]).toString();
  return `/pharmacy/register${print ? "/print" : ""}${q ? `?${q}` : ""}`;
};

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function party(r: PharmacyRegisterEntry) {
  if (r.patientName) return `${r.patientName}${r.uhid ? ` (${r.uhid})` : ""}`;
  if (r.witnessName) return `Witness: ${r.witnessName}`;
  return "—";
}

// The controlled-drug register: every stock change of a scheduled medicine, oldest first, with
// the batch's balance after it. Filter by medicine and dates, then open the print view.
export function ControlledRegisterPage() {
  const { hospital } = useSessionInfo();
  const [filter, setFilter] = useState<RegisterFilter>({});
  const [page, setPage] = useState(1);
  const medicines = useMedicines({ pageSize: 100, isActive: true });
  const scheduled = (medicines.data?.data ?? []).filter((m) => m.schedule);
  const rows = useRegister({ ...filter, page, pageSize: 100 });
  const change = (patch: RegisterFilter) => {
    setFilter((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  const columns: Column<PharmacyRegisterEntry>[] = [
    { key: "when", header: "Date", cell: (r) => <span className="font-mono whitespace-nowrap">{formatDateTime(r.createdAt, hospital.timezone)}</span> },
    {
      key: "medicine",
      header: "Medicine",
      cell: (r) => (
        <span>
          {r.medicineName} <StatusPill tone="warning">Sch {r.schedule}</StatusPill>
        </span>
      ),
    },
    { key: "batch", header: "Batch", cell: (r) => <span className="font-mono">{r.batchNumber}</span> },
    { key: "type", header: "Entry", cell: (r) => REGISTER_ENTRY_LABEL[r.entryType] },
    { key: "ref", header: "Reference", cell: (r) => <span className="font-mono">{r.referenceNumber}</span> },
    { key: "qty", header: "Qty", numeric: true, cell: (r) => signed(r.quantity) },
    { key: "balance", header: "Balance", numeric: true, cell: (r) => r.batchBalanceAfter },
    { key: "party", header: "Patient or witness", cell: party },
    {
      key: "prescriber",
      header: "Prescriber",
      cell: (r) => (r.prescriberName ? `${r.prescriberName} (${r.prescriberRegistrationNumber ?? "no reg."})` : "—"),
    },
  ];

  return (
    <>
      <PageHeader
        title="Controlled drug register"
        description="Every stock change of a Schedule H, H1, X or NDPS medicine, with the batch balance after it"
        actions={
          <Link href={registerHref(filter, true)} className={buttonClass("secondary")}>
            Open print view
          </Link>
        }
      />
      <DataTable
        caption="Controlled drug register"
        columns={columns}
        rows={rows.data?.data}
        rowKey={(r) => r.id}
        loading={rows.isPending}
        busy={rows.isPlaceholderData}
        error={rows.error?.message}
        pagination={rows.data && { ...rows.data.meta, onPageChange: setPage }}
        emptyMessage="No register entries for this medicine and dates."
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Medicine" htmlFor="reg-medicine">
              <Select id="reg-medicine" className="max-w-64" value={filter.medicineId ?? ""} onChange={(e) => change({ medicineId: e.target.value || undefined })}>
                <option value="">All scheduled medicines</option>
                {scheduled.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (Sch {m.schedule})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From" htmlFor="reg-from">
              <DatePicker id="reg-from" value={filter.from ?? ""} onChange={(e) => change({ from: e.target.value || undefined })} />
            </Field>
            <Field label="To" htmlFor="reg-to">
              <DatePicker id="reg-to" value={filter.to ?? ""} onChange={(e) => change({ to: e.target.value || undefined })} />
            </Field>
          </div>
        }
      />
    </>
  );
}

const cell = "border border-black/40 px-1.5 py-1";

// The register as printed for the drug inspector: up to 500 rows of one filter.
export function ControlledRegisterPrintPage({ filter }: { filter: RegisterFilter }) {
  const { hospital: session } = useSessionInfo();
  const hospital = useHospital();
  const rows = useRegister({ ...filter, page: 1, pageSize: 500 });

  if (rows.isPending || hospital.isPending) return <PageSkeleton />;
  if (rows.isError || hospital.isError) {
    return (
      <Alert tone="critical" title="Register could not load">
        {rows.error?.message ?? hospital.error?.message}
      </Alert>
    );
  }
  const period = [filter.from && `from ${formatDate(filter.from, "UTC")}`, filter.to && `to ${formatDate(filter.to, "UTC")}`].filter(Boolean).join(" ") || "all dates";

  return (
    <PrintLayout hospital={hospital.data} title="Controlled drug register" subtitle={`Entries ${period}`} backHref={registerHref(filter)} backLabel="Back to register">
      {rows.data.meta.total > rows.data.data.length && (
        <p className="text-[9pt] print:hidden">
          Showing the first {rows.data.data.length} of {rows.data.meta.total} entries. Narrow the dates to print the rest.
        </p>
      )}
      <table className="w-full border-collapse text-[8.5pt]" aria-label="Register entries">
        <thead>
          <tr className="text-left">
            <th className={cell}>Date</th>
            <th className={cell}>Medicine</th>
            <th className={cell}>Batch</th>
            <th className={cell}>Entry</th>
            <th className={cell}>Reference</th>
            <th className={`${cell} text-right`}>Qty</th>
            <th className={`${cell} text-right`}>Balance</th>
            <th className={cell}>Patient or witness</th>
            <th className={cell}>Prescriber, reg. no.</th>
            <th className={cell}>By</th>
          </tr>
        </thead>
        <tbody>
          {rows.data.data.map((r) => (
            <tr key={r.id}>
              <td className={`${cell} font-mono whitespace-nowrap`}>{formatDateTime(r.createdAt, session.timezone)}</td>
              <td className={cell}>
                {r.medicineName} (Sch {r.schedule})
              </td>
              <td className={`${cell} font-mono`}>{r.batchNumber}</td>
              <td className={cell}>{REGISTER_ENTRY_LABEL[r.entryType]}</td>
              <td className={`${cell} font-mono`}>{r.referenceNumber}</td>
              <td className={`${cell} text-right font-mono`}>{signed(r.quantity)}</td>
              <td className={`${cell} text-right font-mono`}>{r.batchBalanceAfter}</td>
              <td className={cell}>{party(r)}</td>
              <td className={cell}>{r.prescriberName ? `${r.prescriberName}, ${r.prescriberRegistrationNumber ?? ""}` : "—"}</td>
              <td className={cell}>{r.recordedByName ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-8 text-[9pt]">Pharmacist in charge: ______________________ Signature and date: ______________________</p>
    </PrintLayout>
  );
}
