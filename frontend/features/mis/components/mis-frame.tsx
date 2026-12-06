"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Field } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { rangeError } from "../schemas/range";
import type { DateRange } from "../types";

const noSubscribe = () => () => {};

// The range picked by the user, from the 1st of this month to today by default (read after the
// first render, for Cache Components).
export function useMisRange() {
  const { hospital } = useSessionInfo();
  const today = useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
  const [typed, setTyped] = useState<Partial<DateRange>>({});
  const range: DateRange = { from: typed.from ?? (today ? `${today.slice(0, 8)}01` : ""), to: typed.to ?? today };
  return { range, set: (patch: Partial<DateRange>) => setTyped((r) => ({ ...r, ...patch })) };
}

const PAGES = [
  { href: "/mis", label: "Dashboard" },
  { href: "/mis/doctors", label: "Doctor performance" },
  { href: "/mis/diseases", label: "Disease statistics" },
] as const;

// Every MIS screen: title, links between the three screens, the date range, and errors.
export function MisFrame({
  title,
  description,
  current,
  range,
  onRangeChange,
  error,
  unavailable,
  children,
}: {
  title: string;
  description: string;
  current: (typeof PAGES)[number]["href"];
  range: DateRange;
  onRangeChange: (patch: Partial<DateRange>) => void;
  error?: string;
  unavailable?: string[];
  children: ReactNode;
}) {
  const invalid = range.from && range.to ? rangeError(range) : null;
  return (
    <>
      <PageHeader title={title} description={description} />
      <nav aria-label="MIS screens" className="flex flex-wrap gap-4 text-label">
        {PAGES.map((p) =>
          p.href === current ? (
            <span key={p.href} aria-current="page" className="font-semibold text-ink">
              {p.label}
            </span>
          ) : (
            <Link key={p.href} href={p.href} className="text-primary underline">
              {p.label}
            </Link>
          ),
        )}
      </nav>
      <div className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface p-3">
        <Field label="From" htmlFor="mis-from">
          <DatePicker id="mis-from" value={range.from} max={range.to || undefined} onChange={(e) => onRangeChange({ from: e.target.value })} />
        </Field>
        <Field label="To" htmlFor="mis-to" error={invalid ?? undefined}>
          <DatePicker id="mis-to" value={range.to} min={range.from || undefined} invalid={!!invalid} onChange={(e) => onRangeChange({ to: e.target.value })} />
        </Field>
      </div>
      {error && (
        <Alert tone="critical" title="Dashboard could not load">
          {error}
        </Alert>
      )}
      {unavailable && unavailable.length > 0 && (
        <Alert tone="info" title="Some figures are not available yet">
          {unavailable.length} figure{unavailable.length === 1 ? " is" : "s are"} shown as Not available until the source module exports it.
        </Alert>
      )}
      {children}
    </>
  );
}

export const NOT_AVAILABLE = "Not available";
