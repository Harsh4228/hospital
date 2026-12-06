"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input } from "@/shared/components/field";
import { MonthPicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useIndicatorTrend, useRecordValue } from "../hooks/use-quality";
import { valueSchema, valueToBody, type ValueFormInput, type ValueFormValues } from "../schemas/quality-schemas";
import { TARGET_STATUS, type QualityIndicator, type QualityIndicatorValue } from "../types";
import { formatRate, targetWords } from "./indicator-format";

function ValueForm({ indicator, values }: { indicator: QualityIndicator; values: QualityIndicatorValue[] }) {
  const record = useRecordValue(indicator.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ValueFormInput, unknown, ValueFormValues>({ resolver: zodResolver(valueSchema), defaultValues: { month: "", numerator: "", denominator: "", note: "" } });
  const submit = handleSubmit((v) => {
    setFormError(null);
    // Correcting a month already entered sends the version it loaded.
    const existing = values.find((x) => x.month === v.month);
    record.mutate(valueToBody(v, existing?.version), {
      onSuccess: (saved) => {
        toast(`${saved.month} saved: ${TARGET_STATUS[saved.status].label.toLowerCase()}`);
        reset();
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["month", "numerator", "denominator", "note"])),
    });
  });
  return (
    <Card title="Enter a month" description="Entering a month already shown replaces its value.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_2fr_auto] sm:items-end">
          <Field label="Month" htmlFor="val-month" required error={errors.month?.message}>
            <MonthPicker id="val-month" invalid={!!errors.month} {...register("month")} />
          </Field>
          <Field label="Numerator" htmlFor="val-num" required error={errors.numerator?.message}>
            <Input id="val-num" inputMode="numeric" className="font-mono" invalid={!!errors.numerator} {...register("numerator")} />
          </Field>
          <Field label="Denominator" htmlFor="val-den" required error={errors.denominator?.message}>
            <Input id="val-den" inputMode="numeric" className="font-mono" invalid={!!errors.denominator} {...register("denominator")} />
          </Field>
          <Field label="Note (optional)" htmlFor="val-note">
            <Input id="val-note" {...register("note")} />
          </Field>
          <Button type="submit" disabled={record.isPending}>
            Save month
          </Button>
        </div>
      </form>
    </Card>
  );
}

// Trend as a table with a bar per month (tokens only), the target line in words, and a status
// word on every row so nothing depends on colour.
function TrendTable({ indicator, values }: { indicator: QualityIndicator; values: QualityIndicatorValue[] }) {
  const max = Math.max(indicator.target, ...values.map((v) => v.rate ?? 0)) || 1;
  return (
    <Card title="Trend" description={`Target: ${targetWords(indicator)}`}>
      {values.length === 0 ? (
        <p className="text-ink-muted">No months entered yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">{`Monthly values of ${indicator.name}`}</caption>
            <thead className="border-b border-border text-label text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Month
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Numerator
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Denominator
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Rate
                </th>
                <th scope="col" className="w-1/3 px-3 py-2">
                  <span className="sr-only">Bar</span>
                </th>
                <th scope="col" className="px-3 py-2">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {values.map((v) => (
                <tr key={v.id}>
                  <td className="px-3 py-2 font-mono">{v.month}</td>
                  <td className="px-3 py-2 text-right font-mono">{v.numerator}</td>
                  <td className="px-3 py-2 text-right font-mono">{v.denominator}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatRate(v.rate, indicator.unit)}</td>
                  <td className="px-3 py-2" aria-hidden>
                    <div className="relative h-3 rounded-sm bg-surface-sunken">
                      <div className={`h-3 rounded-sm ${v.status === "MET" ? "bg-success" : "bg-warning"}`} style={{ width: `${Math.min(100, ((v.rate ?? 0) / max) * 100)}%` }} />
                      <div className="absolute inset-y-[-2px] w-0.5 bg-ink" style={{ left: `${Math.min(100, (indicator.target / max) * 100)}%` }} />
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <StatusPill tone={TARGET_STATUS[v.status].tone}>{TARGET_STATUS[v.status].label}</StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function IndicatorDetailPage({ indicatorId }: { indicatorId: string }) {
  const canManage = usePermission("quality.manage");
  const trend = useIndicatorTrend(indicatorId);
  if (trend.isPending) return <PageSkeleton />;
  if (trend.error) return <Alert tone="critical" title="Indicator not loaded">{trend.error.message}</Alert>;
  const { indicator, values } = trend.data;
  return (
    <>
      <PageHeader title={indicator.name} description={`${indicator.code}, monthly`} />
      <div className="flex flex-col gap-4">
        <Card title="Definition">
          <DetailList>
            <DetailRow label="Numerator">{indicator.numeratorDefinition}</DetailRow>
            <DetailRow label="Denominator">{indicator.denominatorDefinition}</DetailRow>
            <DetailRow label="Rate">{`Numerator / denominator x ${indicator.multiplier} (${indicator.unit})`}</DetailRow>
            <DetailRow label="Target">{targetWords(indicator)}</DetailRow>
          </DetailList>
        </Card>
        {canManage && <ValueForm indicator={indicator} values={values} />}
        <TrendTable indicator={indicator} values={values} />
      </div>
    </>
  );
}
