"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatTime } from "../time";
import { todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useKitchen, useMarkServed } from "../hooks/use-diet";
import { DIET_MEALS, MEAL_LABELS, TEXTURE_LABELS, type DietMeal, type KitchenEntry } from "../types";

// Today's meal list for the kitchen: counts per ward and diet for the chosen meal, then each
// patient with allergies always shown, and a mark-served action.
export function KitchenPage() {
  const { hospital } = useSessionInfo();
  const [date, setDate] = useState(() => todayIn(hospital.timezone));
  const [meal, setMeal] = useState<DietMeal>("LUNCH");
  const kitchen = useKitchen(date);
  const markServed = useMarkServed();
  const canServe = usePermission("diet.kitchen.manage");

  const rows = (kitchen.data?.entries ?? []).filter((e) => e.meals.some((m) => m.meal === meal));
  const counts = (kitchen.data?.counts ?? []).filter((c) => c.meal === meal);

  const columns: Column<KitchenEntry>[] = [
    {
      key: "bed",
      header: "Ward and bed",
      cell: (e) => (
        <span className="flex flex-col">
          <span>{e.wardName}</span>
          <span className="font-mono text-caption text-ink-muted">{e.bedCode}</span>
        </span>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      cell: (e) => (
        <span className="flex flex-col">
          <Link href={`/diet/admissions/${e.admissionId}`} className="font-medium text-primary underline-offset-2 hover:underline">
            {e.patientName}
          </Link>
          <span className="font-mono text-caption text-ink-muted">{e.mrn}</span>
        </span>
      ),
    },
    {
      key: "diet",
      header: "Diet",
      cell: (e) => (
        <span className="flex flex-col">
          <span className="font-medium">
            {e.dietType.name}, {TEXTURE_LABELS[e.texture].toLowerCase()}
          </span>
          {e.restrictions && <span className="text-caption">{e.restrictions}</span>}
          {e.notes && <span className="text-caption text-ink-muted">{e.notes}</span>}
        </span>
      ),
    },
    {
      key: "allergies",
      header: "Allergies",
      cell: (e) => (e.allergies.length > 0 ? <StatusPill tone="critical">{e.allergies.join(", ")}</StatusPill> : <span className="text-ink-muted">None recorded</span>),
    },
    {
      key: "served",
      header: "Served",
      cell: (e) => {
        const m = e.meals.find((x) => x.meal === meal);
        return m?.servedAt ? (
          <span className="flex flex-col">
            <StatusPill tone="success">Served</StatusPill>
            <span className="font-mono text-caption text-ink-muted">
              {formatTime(m.servedAt, hospital.timezone)} {m.servedByName ?? ""}
            </span>
          </span>
        ) : (
          <StatusPill tone="warning">Not served</StatusPill>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader title="Kitchen meals" description="Admitted patients with a diet order, by ward. Discharged patients drop off the list." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Day" htmlFor="kitchen-date">
          <DatePicker id="kitchen-date" className="font-mono" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        <Field label="Meal" htmlFor="kitchen-meal">
          <Select id="kitchen-meal" value={meal} onChange={(e) => setMeal(e.target.value as DietMeal)}>
            {DIET_MEALS.map((m) => (
              <option key={m} value={m}>
                {MEAL_LABELS[m]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {markServed.error && (
        <div className="mb-4">
          <Alert tone="warning" title="Not marked served">
            {markServed.error.message}
          </Alert>
        </div>
      )}
      <div className="mb-4">
        <Card title={`${MEAL_LABELS[meal]}: count by ward and diet`}>
          {counts.length === 0 ? (
            <p className="text-ink-muted">No {MEAL_LABELS[meal].toLowerCase()} ordered for this day.</p>
          ) : (
            <table className="w-full text-left">
              <caption className="sr-only">Meal counts</caption>
              <thead>
                <tr className="text-label text-ink-muted">
                  <th className="py-1 font-medium">Ward</th>
                  <th className="py-1 font-medium">Diet</th>
                  <th className="py-1 text-right font-medium">Meals</th>
                </tr>
              </thead>
              <tbody>
                {counts.map((c) => (
                  <tr key={`${c.wardName}:${c.dietTypeId}`} className="border-t border-border">
                    <td className="py-1">{c.wardName}</td>
                    <td className="py-1">{c.dietTypeName}</td>
                    <td className="py-1 text-right font-mono">{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <DataTable
        caption={`${MEAL_LABELS[meal]} list`}
        columns={columns}
        rows={kitchen.data ? rows : undefined}
        rowKey={(e) => e.orderId}
        loading={kitchen.isPending}
        busy={kitchen.isPlaceholderData}
        error={kitchen.error?.message}
        emptyMessage="No patient has this meal ordered."
        actions={(e) =>
          canServe && !e.meals.find((m) => m.meal === meal)?.servedAt ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={markServed.isPending}
              onClick={() =>
                markServed.mutate({ orderId: e.orderId, meal, date }, { onSuccess: () => toast(`${MEAL_LABELS[meal]} served to ${e.patientName}`) })
              }
            >
              Mark served
            </Button>
          ) : null
        }
      />
    </>
  );
}
