"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { Pagination } from "@/shared/components/pagination";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMarkVitalsEnteredInError, useRecordVitals, useVitals } from "../hooks/use-patients";
import { emptyVitals, vitalsFormToBody, vitalsSchema, type VitalsForm } from "../schemas/patient-schemas";
import type { Vitals } from "../types";

// Adult reference ranges, used only to draw attention. "H!"/"L!" are urgent.
type Flag = "H" | "L" | "H!" | "L!" | null;

function flagFor(kind: string, v: Vitals): Flag {
  switch (kind) {
    case "bp":
      if (v.systolic === null || v.diastolic === null) return null;
      if (v.systolic >= 180 || v.diastolic >= 120) return "H!";
      if (v.systolic < 80) return "L!";
      if (v.systolic >= 140 || v.diastolic >= 90) return "H";
      if (v.systolic < 90) return "L";
      return null;
    case "pulse":
      if (v.pulse === null) return null;
      return v.pulse > 130 ? "H!" : v.pulse < 40 ? "L!" : v.pulse > 100 ? "H" : v.pulse < 60 ? "L" : null;
    case "rr":
      if (v.respiratoryRate === null) return null;
      return v.respiratoryRate > 30 ? "H!" : v.respiratoryRate < 8 ? "L!" : v.respiratoryRate > 20 ? "H" : v.respiratoryRate < 12 ? "L" : null;
    case "temp":
      if (v.temperatureC === null) return null;
      return v.temperatureC >= 40 ? "H!" : v.temperatureC < 35 ? "L!" : v.temperatureC >= 38 ? "H" : null;
    case "spo2":
      if (v.spo2 === null) return null;
      return v.spo2 < 90 ? "L!" : v.spo2 < 94 ? "L" : null;
    default:
      return null;
  }
}

// Flagged values get a tinted cell and a text flag, so the meaning survives printing and colour blindness.
function Reading({ value, flag }: { value: ReactNode; flag: Flag }) {
  if (value === null) return <span className="text-ink-muted">—</span>;
  const urgent = flag?.endsWith("!");
  return (
    <span className={flag ? `-m-1 inline-block rounded-sm p-1 font-semibold ${urgent ? "bg-critical-soft text-critical" : "bg-warning-soft text-warning"}` : ""}>
      {value}
      {flag && <span className="ml-1 text-caption">{flag}</span>}
    </span>
  );
}

function bmi(v: Vitals) {
  if (!v.weightKg || !v.heightCm) return null;
  return (v.weightKg / (v.heightCm / 100) ** 2).toFixed(1);
}

const FIELDS: { name: keyof VitalsForm; label: string; unit: string }[] = [
  { name: "systolic", label: "BP systolic", unit: "mmHg" },
  { name: "diastolic", label: "BP diastolic", unit: "mmHg" },
  { name: "pulse", label: "Pulse", unit: "/min" },
  { name: "respiratoryRate", label: "Resp. rate", unit: "/min" },
  { name: "temperatureC", label: "Temperature", unit: "°C" },
  { name: "spo2", label: "SpO2", unit: "%" },
  { name: "weightKg", label: "Weight", unit: "kg" },
  { name: "heightCm", label: "Height", unit: "cm" },
];

function RecordVitalsDialog({ patientId, open, onClose }: { patientId: string; open: boolean; onClose: () => void }) {
  const record = useRecordVitals(patientId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<VitalsForm>({ resolver: zodResolver(vitalsSchema), defaultValues: emptyVitals });

  const close = () => {
    reset(emptyVitals);
    setFormError(null);
    onClose();
  };

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    record.mutate(vitalsFormToBody(values), {
      onSuccess: close,
      onError: (error) => setFormError(applyApiErrors(error, setError, FIELDS.map((f) => f.name))),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Record vitals"
      description="Fill in what you measured; leave the rest empty. The time is now."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="vitals-form" disabled={record.isPending}>
            {record.isPending ? "Saving…" : "Save vitals"}
          </Button>
        </>
      }
    >
      <form id="vitals-form" onSubmit={onSubmit} noValidate className="grid grid-cols-2 gap-4">
        {formError && (
          <div className="col-span-2">
            <Alert tone="critical" title="Not saved">{formError}</Alert>
          </div>
        )}
        {FIELDS.map((f) => (
          <Field key={f.name} label={`${f.label} (${f.unit})`} htmlFor={`v-${f.name}`} error={errors[f.name]?.message}>
            <Input id={`v-${f.name}`} inputMode="decimal" className="max-w-32 font-mono" invalid={!!errors[f.name]} {...register(f.name)} />
          </Field>
        ))}
        <Field label="Notes (optional)" htmlFor="v-notes" className="col-span-2">
          <Input id="v-notes" {...register("notes")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function VitalsTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const canRecord = usePermission("patients.vitals.record");
  const [page, setPage] = useState(1);
  const vitals = useVitals(patientId, page);
  const markError = useMarkVitalsEnteredInError(patientId);
  const [recording, setRecording] = useState(false);
  const [voiding, setVoiding] = useState<Vitals | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-label text-ink-muted">Flags use adult reference ranges: H high, L low, ! urgent.</p>
        {canRecord && <Button onClick={() => setRecording(true)}>Record vitals</Button>}
      </div>
      {vitals.isError && <Alert tone="critical" title="Vitals could not load">{vitals.error.message}</Alert>}
      <div className="overflow-x-auto rounded-sm border border-border bg-surface">
        <table className="w-full border-collapse text-[14px] leading-5">
          <caption className="sr-only">Vitals</caption>
          <thead>
            <tr>
              {["Time", "BP", "Pulse", "RR", "Temp °C", "SpO2 %", "Weight", "BMI", "By", ""].map((h) => (
                <th key={h} scope="col" className="border-b border-border bg-surface-sunken px-3 py-2 text-left text-label font-medium whitespace-nowrap text-ink-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {vitals.isPending ? (
              <tr>
                <td colSpan={10} className="p-6 text-center font-sans text-ink-muted">
                  Loading…
                </td>
              </tr>
            ) : vitals.data?.data.length === 0 ? (
              <tr>
                <td colSpan={10} className="p-6 text-center font-sans text-ink-muted">
                  No vitals recorded yet.
                </td>
              </tr>
            ) : (
              vitals.data?.data.map((v) => (
                <tr key={v.id} className="border-b border-border last:border-b-0">
                  <td className="p-3 whitespace-nowrap">{formatDateTime(v.recordedAt, hospital.timezone)}</td>
                  <td className="p-3 whitespace-nowrap">
                    <Reading value={v.systolic !== null ? `${v.systolic}/${v.diastolic}` : null} flag={flagFor("bp", v)} />
                  </td>
                  <td className="p-3">
                    <Reading value={v.pulse} flag={flagFor("pulse", v)} />
                  </td>
                  <td className="p-3">
                    <Reading value={v.respiratoryRate} flag={flagFor("rr", v)} />
                  </td>
                  <td className="p-3">
                    <Reading value={v.temperatureC?.toFixed(1) ?? null} flag={flagFor("temp", v)} />
                  </td>
                  <td className="p-3">
                    <Reading value={v.spo2} flag={flagFor("spo2", v)} />
                  </td>
                  <td className="p-3 whitespace-nowrap">{v.weightKg !== null ? `${v.weightKg} kg` : <span className="text-ink-muted">—</span>}</td>
                  <td className="p-3">{bmi(v) ?? <span className="text-ink-muted">—</span>}</td>
                  <td className="p-3 font-sans text-label">{v.recordedBy?.name ?? "—"}</td>
                  <td className="p-3 text-right font-sans">
                    {canRecord && (
                      <Button variant="ghost" size="sm" onClick={() => setVoiding(v)}>
                        Entered in error
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {vitals.data && vitals.data.meta.total > vitals.data.meta.pageSize && <Pagination {...vitals.data.meta} onPageChange={setPage} />}

      {canRecord && <RecordVitalsDialog patientId={patientId} open={recording} onClose={() => setRecording(false)} />}
      <Dialog
        open={voiding !== null}
        onClose={() => setVoiding(null)}
        title="Mark this reading as entered in error?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setVoiding(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={markError.isPending}
              onClick={() => voiding && markError.mutate(voiding.id, { onSuccess: () => setVoiding(null) })}
            >
              Mark as entered in error
            </Button>
          </>
        }
      >
        <p>
          The reading from <span className="font-mono">{voiding && formatDateTime(voiding.recordedAt, hospital.timezone)}</span> is hidden from
          the chart. It stays in the record and the audit log.
        </p>
      </Dialog>
    </div>
  );
}
