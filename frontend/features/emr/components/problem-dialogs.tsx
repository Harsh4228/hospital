"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useAddProblem, useMarkProblemInError, useUpdateProblem } from "../hooks/use-emr";
import { problemDefaults, problemSchema, reasonSchema, toProblemBody, type ProblemFormInput, type ProblemFormValues } from "../schemas/emr-schemas";
import { PROBLEM_STATUS_LABELS, PROBLEM_STATUSES, type EmrProblem } from "../types";

const FIELDS = ["title", "icd10Code", "onsetDate", "status", "resolvedDate", "notes"] as const;

// Add a problem, or edit / resolve / reopen one (`problem` given). Edits send the loaded version.
export function ProblemDialog({ patientId, problem, resolve = false, onClose }: { patientId: string; problem?: EmrProblem; resolve?: boolean; onClose: () => void }) {
  const add = useAddProblem(patientId);
  const update = useUpdateProblem(patientId);
  const saving = add.isPending || update.isPending;
  const [formError, setFormError] = useState<string | null>(null);
  const defaults = problemDefaults(problem);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ProblemFormInput, unknown, ProblemFormValues>({
    resolver: zodResolver(problemSchema),
    defaultValues: resolve ? { ...defaults, status: "RESOLVED" } : defaults,
  });
  const status = useWatch({ control, name: "status" });

  const submit = handleSubmit((values) => {
    setFormError(null);
    const body = toProblemBody(values);
    const onError = (error: unknown) => setFormError(applyApiErrors(error, setError, FIELDS));
    if (problem) {
      update.mutate({ problem, body }, { onSuccess: (p) => (toast(p.status === "RESOLVED" && problem.status === "ACTIVE" ? "Problem resolved" : "Problem saved"), onClose()), onError });
    } else {
      add.mutate(body, { onSuccess: () => (toast("Problem added"), onClose()), onError });
    }
  });

  const title = problem ? (resolve ? `Resolve ${problem.title}` : "Edit problem") : "Add problem";
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="problem-form" disabled={saving}>
            {problem ? (resolve ? "Resolve problem" : "Save problem") : "Add problem"}
          </Button>
        </>
      }
    >
      <form id="problem-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <Field label="Problem" htmlFor="problem-title" required error={errors.title?.message} hint="e.g. Type 2 diabetes">
          <Input id="problem-title" invalid={!!errors.title} {...register("title")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ICD-10 code (optional)" htmlFor="problem-icd" error={errors.icd10Code?.message} hint="e.g. E11.9">
            <Input id="problem-icd" className="font-mono" autoComplete="off" invalid={!!errors.icd10Code} {...register("icd10Code")} />
          </Field>
          <Field label="Onset date (optional)" htmlFor="problem-onset" error={errors.onsetDate?.message}>
            <DatePicker id="problem-onset" className="font-mono" invalid={!!errors.onsetDate} {...register("onsetDate")} />
          </Field>
          <Field label="Status" htmlFor="problem-status" required>
            <Select id="problem-status" {...register("status")}>
              {PROBLEM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROBLEM_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          {status === "RESOLVED" && (
            <Field label="Resolved date" htmlFor="problem-resolved" required error={errors.resolvedDate?.message}>
              <DatePicker id="problem-resolved" className="font-mono" invalid={!!errors.resolvedDate} {...register("resolvedDate")} />
            </Field>
          )}
        </div>
        <Field label="Notes (optional)" htmlFor="problem-notes" error={errors.notes?.message}>
          <Textarea id="problem-notes" rows={3} invalid={!!errors.notes} {...register("notes")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Never deleted: the entry stays on the list, struck out, with the reason.
export function MarkProblemErrorDialog({ patientId, problem, onClose }: { patientId: string; problem: EmrProblem; onClose: () => void }) {
  const mark = useMarkProblemInError(patientId);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ reason: string }>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) => mark.mutate({ problem, reason }, { onSuccess: () => (toast("Problem marked entered in error"), onClose()) }));
  return (
    <Dialog
      open
      onClose={onClose}
      title="Mark entered in error"
      description={`"${problem.title}" stays on the list, struck out, with your reason. It leaves the active problems.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" form="problem-error-form" disabled={mark.isPending}>
            Mark in error
          </Button>
        </>
      }
    >
      <form id="problem-error-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {mark.error && (
          <Alert tone="warning" title="Not marked">
            {mark.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="problem-error-reason" required error={errors.reason?.message} hint="e.g. Wrong patient">
          <Input id="problem-error-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}
