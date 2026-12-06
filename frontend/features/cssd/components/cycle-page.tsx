"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input, Select } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCycle, useRecordResults } from "../hooks/use-cssd";
import { resultsSchema, toLocalInput, toResultsBody, type ResultsFormInput, type ResultsFormValues } from "../schemas/cssd-schemas";
import { CYCLE_STATUS, INDICATOR, INDICATOR_RESULTS, METHOD_LABELS, setState, type CssdCycle, type IndicatorResult } from "../types";

function IndicatorSelect({ id, label, recorded, register }: { id: string; label: string; recorded: IndicatorResult; register: ReturnType<typeof useForm<ResultsFormInput, unknown, ResultsFormValues>>["register"] }) {
  const locked = recorded !== "PENDING";
  return (
    <Field label={label} htmlFor={id} hint={locked ? "Recorded; cannot be changed" : undefined}>
      <Select id={id} disabled={locked} {...register(id === "cssd-chem" ? "chemicalResult" : "biologicalResult")}>
        {INDICATOR_RESULTS.map((r) => (
          <option key={r} value={r}>
            {INDICATOR[r].label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function ResultsCard({ cycle }: { cycle: CssdCycle }) {
  const record = useRecordResults(cycle.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ResultsFormInput, unknown, ResultsFormValues>({
    resolver: zodResolver(resultsSchema),
    values: { chemicalResult: cycle.chemicalResult, biologicalResult: cycle.biologicalResult, endedAt: toLocalInput(cycle.endedAt), note: "" },
  });
  const submit = handleSubmit((v) => {
    const body = toResultsBody(v, cycle);
    const failing = body.chemicalResult === "FAIL" || body.biologicalResult === "FAIL";
    if (failing && !window.confirm(`Record a failed indicator? Every set of ${cycle.cycleNumber} will be recalled, including sets already issued.`)) return;
    setFormError(null);
    record.mutate(body, {
      onSuccess: (c) => toast(c.status === "FAILED" ? `${c.cycleNumber} failed: load recalled` : `Results of ${c.cycleNumber} recorded`),
      onError: (e) => setFormError(applyApiErrors(e, setError, ["chemicalResult", "biologicalResult", "endedAt", "note"])),
    });
  });
  return (
    <Card title="Indicator results" description="Sets are released when the chemical indicator passes. A fail on either indicator recalls the whole load.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Results not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <IndicatorSelect id="cssd-chem" label="Chemical indicator" recorded={cycle.chemicalResult} register={register} />
          <IndicatorSelect id="cssd-bio" label="Biological indicator" recorded={cycle.biologicalResult} register={register} />
          <Field label="Cycle ended" htmlFor="cssd-ended" hint="Default: now, once a result is in" error={errors.endedAt?.message}>
            <DateTimePicker id="cssd-ended" className="font-mono" invalid={!!errors.endedAt} {...register("endedAt")} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="cssd-results-note" error={errors.note?.message}>
          <Input id="cssd-results-note" {...register("note")} />
        </Field>
        <div>
          <Button type="submit" disabled={record.isPending}>
            Record results
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function CyclePage({ cycleId }: { cycleId: string }) {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const canManage = usePermission("cssd.manage");
  const { data: cycle, isPending, error } = useCycle(cycleId);

  if (isPending) return <PageSkeleton />;
  if (error || !cycle)
    return (
      <Alert tone="warning" title="Cycle could not load">
        {error?.message ?? "Try again in a moment."}
      </Alert>
    );

  const status = CYCLE_STATUS[cycle.status];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Cycle ${cycle.cycleNumber}`} description={`${cycle.sterilizerName}, load ${cycle.loadNumber}, ${METHOD_LABELS[cycle.method]}`} />
      {cycle.recalledAtDepartments > 0 && (
        <Alert tone="critical" title={`${cycle.recalledAtDepartments} recalled sets are still at departments`}>
          This load failed an indicator. Fetch these sets before they are used on a patient, and take them back here.
        </Alert>
      )}
      {cycle.status === "FAILED" && cycle.recalledAtDepartments === 0 && (
        <Alert tone="warning" title="Load failed and recalled">
          Every set of this load needs reprocessing in a new cycle.
        </Alert>
      )}
      <Card title="Cycle">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
          </DetailRow>
          <DetailRow label="Started">
            <span className="font-mono">{formatDateTime(cycle.startedAt, tz)}</span>
          </DetailRow>
          <DetailRow label="Ended">{cycle.endedAt && <span className="font-mono">{formatDateTime(cycle.endedAt, tz)}</span>}</DetailRow>
          <DetailRow label="Chemical indicator">
            <StatusPill tone={INDICATOR[cycle.chemicalResult].tone}>{INDICATOR[cycle.chemicalResult].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Biological indicator">
            <StatusPill tone={INDICATOR[cycle.biologicalResult].tone}>{INDICATOR[cycle.biologicalResult].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Note">{cycle.note}</DetailRow>
        </DetailList>
      </Card>
      {canManage && cycle.status === "IN_PROGRESS" && <ResultsCard cycle={cycle} />}
      <Card title={`Sets in this load (${cycle.sets.length})`}>
        <ul className="divide-y divide-border rounded-md border border-border">
          {cycle.sets.map((s) => {
            const state = setState(s);
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span>
                  <span className="font-mono font-semibold">{s.code}</span> {s.name}
                </span>
                {s.movedOn ? <span className="text-label text-ink-muted">Loaded again in a later cycle</span> : <StatusPill tone={state.tone}>{state.label}</StatusPill>}
              </li>
            );
          })}
        </ul>
        <Link href="/cssd" className="text-label text-primary underline-offset-2 hover:underline">
          Back to instrument sets
        </Link>
      </Card>
    </div>
  );
}
