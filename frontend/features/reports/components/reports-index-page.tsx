"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/shared/components/page-header";
import { useSessionInfo } from "@/shared/lib/session-context";
import { REPORT_KEYS, REPORTS } from "../types";

// The reports this role can open, each a table with date filters, Excel export and printing.
export function ReportsIndexPage() {
  const { permissions } = useSessionInfo();
  const open = REPORT_KEYS.filter((key) => permissions.has(REPORTS[key].permission));
  return (
    <>
      <PageHeader title="Reports" description="Tables you can filter by date, export to Excel or print" />
      <ul aria-label="Reports" className="grid gap-3 sm:grid-cols-2">
        {open.map((key) => (
          <li key={key}>
            <Link href={`/reports/${key}`} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface p-4 hover:border-border-strong">
              <span>
                <span className="block font-semibold">{REPORTS[key].title}</span>
                <span className="text-label text-ink-muted">{REPORTS[key].description}</span>
              </span>
              <ChevronRight size={20} aria-hidden className="text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
