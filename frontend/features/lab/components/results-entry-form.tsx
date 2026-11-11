"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import type { LabOrderDetail } from "../types";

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

export function ResultsEntryForm({
  order,
  onSubmit,
  isSubmitting = false,
  onCancel,
}: {
  order: LabOrderDetail;
  onSubmit: (results: Array<{ orderItemId: string; parameterId: string; value: string; notes?: string | null }>) => void;
  isSubmitting?: boolean;
  onCancel: () => void;
}) {
  // Initialize entries from existing results or prepare blank rows for each item
  const [rows, setRows] = useState<ResultInputState[]>(() => {
    const list: ResultInputState[] = [];
    for (const item of order.items) {
      if (item.results && item.results.length > 0) {
        for (const res of item.results) {
          list.push({
            orderItemId: item.id,
            parameterId: res.parameterId,
            testName: item.testName,
            parameterName: res.parameterName,
            unit: res.unit ?? null,
            referenceRange: res.referenceRange ?? null,
            value: res.value,
            notes: res.notes ?? "",
          });
        }
      } else {
        // Fallback for new parameter entry
        list.push({
          orderItemId: item.id,
          parameterId: item.testId, // fallback
          testName: item.testName,
          parameterName: item.testName,
          unit: null,
          referenceRange: null,
          value: "",
          notes: "",
        });
      }
    }
    return list;
  });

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
                    value={row.value}
                    onChange={(e) => handleChange(idx, "value", e.target.value)}
                    placeholder="Enter value"
                    className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-body text-ink focus:border-primary focus:outline-none"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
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

