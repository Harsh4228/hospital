"use client";

import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Field } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { reportsApi } from "../api/reports-api";
import { REPORTS, type DateRange, type ReportKey } from "../types";

const noSubscribe = () => () => {};

// Today in the hospital's time zone, read after the first render (Cache Components).
export function useToday() {
  const { hospital } = useSessionInfo();
  return useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
}

// A range typed by the user, starting from the 1st of this month to today.
export function useDateRange() {
  const today = useToday();
  const [typed, setTyped] = useState<Partial<DateRange>>({});
  const range: DateRange = { from: typed.from ?? (today ? `${today.slice(0, 8)}01` : ""), to: typed.to ?? today };
  return { range, set: (patch: Partial<DateRange>) => setTyped((r) => ({ ...r, ...patch })) };
}

export function DateRangeFields({ range, onChange }: { range: DateRange; onChange: (patch: Partial<DateRange>) => void }) {
  return (
    <>
      <Field label="From" htmlFor="report-from">
        <DatePicker id="report-from" value={range.from} max={range.to || undefined} onChange={(e) => onChange({ from: e.target.value })} />
      </Field>
      <Field label="To" htmlFor="report-to">
        <DatePicker id="report-to" value={range.to} min={range.from || undefined} onChange={(e) => onChange({ to: e.target.value })} />
      </Field>
    </>
  );
}

// Every report page: title, the filters in one row, Excel export, and printing for a PDF.
export function ReportFrame({
  report,
  filters,
  exportQuery,
  error,
  children,
}: {
  report: ReportKey;
  filters?: ReactNode;
  exportQuery?: Record<string, string | undefined>;
  error?: string;
  children: ReactNode;
}) {
  const [exportError, setExportError] = useState<string | null>(null);
  const exportExcel = () => {
    setExportError(null);
    reportsApi.downloadExcel(report, exportQuery).catch(() => setExportError("The workbook could not be made. Try again."));
  };
  return (
    <>
      <PageHeader
        title={REPORTS[report].title}
        description={REPORTS[report].description}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Link href="/reports" className={buttonClass("ghost")}>
              All reports
            </Link>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={18} aria-hidden /> Print or save PDF
            </Button>
            <Button onClick={exportExcel}>
              <Download size={18} aria-hidden /> Export to Excel
            </Button>
          </div>
        }
      />
      {filters && <div className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface p-3 print:hidden">{filters}</div>}
      {exportError && (
        <Alert tone="critical" title="Not exported">
          {exportError}
        </Alert>
      )}
      {error && (
        <Alert tone="critical" title="Report could not load">
          {error}
        </Alert>
      )}
      {children}
    </>
  );
}
