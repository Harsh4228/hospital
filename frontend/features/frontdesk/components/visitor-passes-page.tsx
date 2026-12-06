"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LogIn, LogOut, Plus, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { PatientPicker, usePatient, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useIssuePass, usePassAction, usePasses } from "../hooks/use-frontdesk";
import { cancelPassSchema, passSchema, passToBody, type PassFormInput, type PassFormValues } from "../schemas/pass-schemas";
import { MAX_ACTIVE_VISITORS, PASS_KIND_LABELS, PASS_KINDS, PASS_STATUS, PASS_STATUSES, type PassStatus, type VisitorPass } from "../types";

const DEFAULT_HOURS = { VISITOR: "4", ATTENDANT: "24" } as const;

function IssuePassDialog({ open, onClose, initialPatient }: { open: boolean; onClose: () => void; initialPatient: PickedPatient | null }) {
  const router = useRouter();
  const issue = useIssuePass();
  const [patient, setPatient] = useState<PickedPatient | null>(initialPatient);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, dirtyFields },
  } = useForm<PassFormInput, unknown, PassFormValues>({
    resolver: zodResolver(passSchema),
    defaultValues: { kind: "VISITOR", visitorName: "", relation: "", visitorPhone: "", validHours: DEFAULT_HOURS.VISITOR, note: "" },
  });
  const kind = useWatch({ control, name: "kind" });

  const submit = handleSubmit((values) => {
    if (!patient) return;
    setFormError(null);
    issue.mutate(passToBody(values, patient.id), {
      onSuccess: (pass) => {
        toast(`Pass ${pass.passNumber} issued`);
        onClose();
        router.push(`/frontdesk/visitors/${pass.id}/print`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["visitorName", "relation", "visitorPhone", "validHours", "note"])),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Issue visitor pass"
      description={`For visitors and attendants of an admitted patient. At most ${MAX_ACTIVE_VISITORS} passes per patient at a time.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="pass-form" disabled={!patient || issue.isPending}>
            <Printer size={18} aria-hidden /> Issue and print
          </Button>
        </>
      }
    >
      {!patient ? (
        <PatientPicker title="Which patient are they visiting?" onPick={setPatient} />
      ) : (
        <form id="pass-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p className="flex flex-wrap items-center gap-2">
            Visiting <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
            {!initialPatient && (
              <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
                Change patient
              </Button>
            )}
          </p>
          {formError && (
            <Alert tone="warning" title="Pass not issued">
              {formError}
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pass for" htmlFor="pass-kind" hint={kind === "ATTENDANT" ? "Stays with the patient, usually one per patient" : "A short visit"}>
              <Select
                id="pass-kind"
                {...register("kind", {
                  onChange: (e) => {
                    if (!dirtyFields.validHours) setValue("validHours", DEFAULT_HOURS[e.target.value as keyof typeof DEFAULT_HOURS]);
                  },
                })}
              >
                {PASS_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {PASS_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Valid for (hours)" htmlFor="pass-hours" error={errors.validHours?.message}>
              <Input id="pass-hours" inputMode="numeric" className="font-mono" invalid={!!errors.validHours} {...register("validHours")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <Field label="Visitor's name" htmlFor="pass-name" required error={errors.visitorName?.message}>
              <Input id="pass-name" autoComplete="off" invalid={!!errors.visitorName} {...register("visitorName")} />
            </Field>
            <Field label="Relation" htmlFor="pass-relation" hint="e.g. Son, Wife">
              <Input id="pass-relation" {...register("relation")} />
            </Field>
          </div>
          <Field label="Phone (optional)" htmlFor="pass-phone" error={errors.visitorPhone?.message}>
            <Input id="pass-phone" inputMode="tel" className="font-mono" invalid={!!errors.visitorPhone} {...register("visitorPhone")} />
          </Field>
          <Field label="Note (optional)" htmlFor="pass-note">
            <Input id="pass-note" {...register("note")} />
          </Field>
        </form>
      )}
    </Dialog>
  );
}

function CancelPassDialog({ pass, onClose }: { pass: VisitorPass; onClose: () => void }) {
  const act = usePassAction();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof cancelPassSchema>, unknown, z.output<typeof cancelPassSchema>>({ resolver: zodResolver(cancelPassSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    act.mutate(
      { action: "cancel", pass, reason },
      {
        onSuccess: (p) => {
          toast(`Pass ${p.passNumber} cancelled`);
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cancel pass ${pass.passNumber}?`}
      description="The pass stops working at once. It is kept in the list with your reason."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep the pass
          </Button>
          <Button variant="danger" type="submit" form="cancel-pass-form" disabled={act.isPending}>
            Cancel pass
          </Button>
        </>
      }
    >
      <form id="cancel-pass-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {act.error && (
          <Alert tone="critical" title="Not cancelled">
            {act.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="cancel-pass-reason" required error={errors.reason?.message}>
          <Input id="cancel-pass-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

const FILTERS: { value: PassStatus | "ACTIVE" | ""; label: string }[] = [
  { value: "ACTIVE", label: "Live (not yet in, or inside)" },
  { value: "CHECKED_IN", label: "Inside now" },
  { value: "", label: "All passes" },
  ...PASS_STATUSES.filter((s) => s !== "CHECKED_IN").map((s) => ({ value: s, label: PASS_STATUS[s].label })),
];

// Visitor and attendant passes: issue one at the counter, check it at the ward door (in and out).
// `patientId` comes from the enquiry desk's "Issue visitor pass" (?patient=).
export function VisitorPassesPage({ patientId }: { patientId?: string }) {
  const fromDesk = usePatient(patientId ?? "");
  const patient: PickedPatient | null = fromDesk.data ? { id: fromDesk.data.id, mrn: fromDesk.data.mrn, fullName: fromDesk.data.fullName } : null;
  const { hospital } = useSessionInfo();
  const list = useListState({ filters: { status: "ACTIVE" as string } });
  const passes = usePasses({ ...list.query, status: (list.filters.status || undefined) as PassStatus | "ACTIVE" | undefined });
  const act = usePassAction();
  const [issuing, setIssuing] = useState(Boolean(patientId));
  const [cancelling, setCancelling] = useState<VisitorPass | null>(null);

  const move = (pass: VisitorPass, action: "check-in" | "check-out") =>
    act.mutate(
      { action, pass },
      { onSuccess: (p) => toast(action === "check-in" ? `${p.visitorName} checked in` : `${p.visitorName} checked out`) },
    );

  const columns: Column<VisitorPass>[] = [
    {
      key: "pass",
      header: "Pass",
      cell: (p) => (
        <span className="flex flex-col">
          <span className="font-mono">{p.passNumber}</span>
          <span className="text-caption text-ink-muted">{PASS_KIND_LABELS[p.kind]}</span>
        </span>
      ),
    },
    {
      key: "visitor",
      header: "Visitor",
      cell: (p) => (
        <span className="flex flex-col">
          <span className="font-medium">
            {p.visitorName}
            {p.relation && <span className="font-normal text-ink-muted"> ({p.relation})</span>}
          </span>
          {p.visitorPhone && <span className="font-mono text-caption text-ink-muted">{formatPhone(p.visitorPhone)}</span>}
        </span>
      ),
    },
    {
      key: "patient",
      header: "Visiting",
      cell: (p) => (
        <span className="flex flex-col">
          <span>{p.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{p.patient.mrn}</span>
        </span>
      ),
    },
    {
      key: "valid",
      header: "Valid until",
      cell: (p) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(p.validUntil, hospital.timezone)}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => (
        <span className="flex flex-col items-start gap-0.5">
          <StatusPill tone={PASS_STATUS[p.status].tone}>{PASS_STATUS[p.status].label}</StatusPill>
          {p.status === "CHECKED_IN" && p.checkedInAt && <span className="font-mono text-caption text-ink-muted">since {formatDateTime(p.checkedInAt, hospital.timezone)}</span>}
          {p.status === "CANCELLED" && p.cancelReason && <span className="text-caption text-ink-muted">{p.cancelReason}</span>}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Visitor passes"
        description="Passes for visitors and attendants of admitted patients. Check them in and out at the ward door."
        actions={
          <Button onClick={() => setIssuing(true)}>
            <Plus size={18} aria-hidden /> Issue pass
          </Button>
        }
      />
      {act.error && !cancelling && (
        <Alert tone="critical" title="Not changed">
          {act.error.message}
        </Alert>
      )}
      <DataTable
        caption="Visitor passes"
        columns={columns}
        rows={passes.data?.data}
        rowKey={(p) => p.id}
        loading={passes.isPending}
        busy={passes.isPlaceholderData}
        error={passes.error?.message}
        emptyMessage={list.filters.status === "ACTIVE" ? "No live passes. Issue one for a visitor at the counter." : "No pass matches."}
        toolbar={
          <Field label="Show" htmlFor="pass-filter">
            <Select id="pass-filter" className="max-w-64" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              {FILTERS.map((f) => (
                <option key={f.value || "all"} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
        }
        actions={(p) => (
          <span className="flex flex-wrap justify-end gap-1">
            {p.status === "ISSUED" && (
              <Button size="sm" variant="secondary" disabled={act.isPending} onClick={() => move(p, "check-in")}>
                <LogIn size={16} aria-hidden /> Check in
              </Button>
            )}
            {p.status === "CHECKED_IN" && (
              <Button size="sm" variant="secondary" disabled={act.isPending} onClick={() => move(p, "check-out")}>
                <LogOut size={16} aria-hidden /> Check out
              </Button>
            )}
            {(p.status === "ISSUED" || p.status === "CHECKED_IN") && (
              <>
                <Link href={`/frontdesk/visitors/${p.id}/print`} className={buttonClass("ghost", "sm")}>
                  Print
                </Link>
                {/* A pass already used is closed by checking the visitor out. */}
                {p.status === "ISSUED" && (
                  <Button size="sm" variant="ghost" onClick={() => setCancelling(p)}>
                    Cancel
                  </Button>
                )}
              </>
            )}
          </span>
        )}
        pagination={passes.data && { ...passes.data.meta, onPageChange: list.setPage }}
      />
      {issuing && (!patientId || !fromDesk.isPending) && <IssuePassDialog key={patient?.id ?? "any"} open onClose={() => setIssuing(false)} initialPatient={patient ?? null} />}
      {cancelling && <CancelPassDialog pass={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}
