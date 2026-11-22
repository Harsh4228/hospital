"use client";

import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { SkeletonList } from "@/shared/components/skeleton";
import { useLabTestsByIds } from "../hooks/use-lab";
import type { LabOrderDetail, LabTestDetail, LabTestParameter } from "../types";

export interface ResultInputState {
  orderItemId: string;
  parameterId: string;
  testName: string;
  parameterName: string;
  unit: string | null;
  referenceRange: string | null;
  value: string;
  notes: string;
}

type Props = {
  order: LabOrderDetail;
  onSubmit: (results: Array<{ orderItemId: string; parameterId: string; value: string; notes?: string | null }>) => void;
  isSubmitting?: boolean;
  onCancel: () => void;
};

// The usual range from the test master, shown as a guide while typing. The API works out the
// range for the patient's age and gender, and the flag, when the result is saved.
function defaultRange(p: LabTestParameter) {
  if (p.defaultNormalLow != null && p.defaultNormalHigh != null) return `${p.defaultNormalLow}–${p.defaultNormalHigh}`;
  if (p.defaultNormalLow != null) return `≥ ${p.defaultNormalLow}`;
  if (p.defaultNormalHigh != null) return `≤ ${p.defaultNormalHigh}`;
  return null;
}

// One row per parameter of each test on the order (from the test master), filled with any
// result already entered. A result is always for a parameter, never for the test as a whole.
export function rowsFor(order: LabOrderDetail, tests: LabTestDetail[]): ResultInputState[] {
  const byId = new Map(tests.map((t) => [t.id, t]));
  return order.items.flatMap((item) => {
    const entered = new Map((item.results ?? []).map((r) => [r.parameterId, r]));
    const parameters = [...(byId.get(item.testId)?.parameters ?? [])].sort((a, b) => a.position - b.position);
    return parameters.map((p) => {
      const res = entered.get(p.id);
      return {
        orderItemId: item.id,
        parameterId: p.id,
        testName: item.testName,
        parameterName: p.name,
        unit: res?.unit ?? p.unit ?? null,
        referenceRange: res?.referenceRange ?? defaultRange(p),
        value: res?.value ?? "",
        notes: res?.notes ?? "",
      };
    });
  });
}

export function ResultsEntryForm(props: Props) {
  const testIds = [...new Set(props.order.items.map((i) => i.testId))];
  const tests = useLabTestsByIds(testIds);
  if (tests.error) {
    return (
      <Alert tone="critical" title="Tests could not load">
        {tests.error.message}
      </Alert>
    );
  }
  if (!tests.data) return <SkeletonList rows={3} label="Loading the tests…" />;
  return <ResultsEntryRows {...props} initialRows={rowsFor(props.order, tests.data)} />;
}

function ResultsEntryRows({ onSubmit, isSubmitting = false, onCancel, initialRows }: Props & { initialRows: ResultInputState[] }) {
  const [rows, setRows] = useState<ResultInputState[]>(initialRows);

  const handleChange = (index: number, field: "value" | "notes", text: string) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index]!, [field]: text };
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = rows.filter((r) => r.value.trim().length > 0);
    if (valid.length === 0) return;

    onSubmit(
      valid.map((r) => ({
        orderItemId: r.orderItemId,
        parameterId: r.parameterId,
        value: r.value.trim(),
        notes: r.notes.trim() || null,
      })),
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-surface-sunken text-caption font-semibold uppercase text-ink-muted">
              <th className="px-4 py-3">Test / Parameter</th>
              <th className="px-4 py-3">Ref. Range & Unit</th>
              <th className="px-4 py-3 w-48">Value *</th>
              <th className="px-4 py-3">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row, idx) => (
              <tr key={`${row.orderItemId}-${row.parameterId}-${idx}`} className="hover:bg-surface-sunken/40">
                <td className="px-4 py-3">
                  <div className="font-medium text-ink">{row.parameterName}</div>
                  <div className="text-caption text-ink-muted">{row.testName}</div>
                </td>
                <td className="px-4 py-3 text-label text-ink-muted">
                  {row.referenceRange ? (
                    <span>{row.referenceRange}</span>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                  {row.unit && <span className="ml-1 text-ink-muted">({row.unit})</span>}
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    required
                    aria-label={`${row.parameterName} value`}
                    value={row.value}
                    onChange={(e) => handleChange(idx, "value", e.target.value)}
                    placeholder="Enter value"
                    className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-body text-ink focus:border-primary focus:outline-none"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    aria-label={`${row.parameterName} notes`}
                    value={row.notes}
                    onChange={(e) => handleChange(idx, "notes", e.target.value)}
                    placeholder="Optional notes"
                    className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-body text-ink focus:border-primary focus:outline-none"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end gap-3 pt-2">
        <Button variant="ghost" type="button" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving Results…" : "Save Results"}
        </Button>
      </div>
    </form>
  );
}

