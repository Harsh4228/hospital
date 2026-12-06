"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDate } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useIssueSet, useReturnSet } from "../hooks/use-cssd";
import { issueSchema, returnSchema, type IssueFormInput, type IssueFormValues, type ReturnFormInput, type ReturnFormValues } from "../schemas/cssd-schemas";
import type { CssdSet } from "../types";

// One dialog for both directions: a sterile set goes out to a department (OT, ward), an issued
// (or recalled) set comes back. What it does follows from the set's status.
export function IssueReturnDialog({ set, onClose }: { set: CssdSet; onClose: () => void }) {
  return set.status === "AVAILABLE" ? <IssueForm set={set} onClose={onClose} /> : <ReturnForm set={set} onClose={onClose} />;
}

function IssueForm({ set, onClose }: { set: CssdSet; onClose: () => void }) {
  const { hospital } = useSessionInfo();
  const departments = useActiveDepartments();
  const issue = useIssueSet();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<IssueFormInput, unknown, IssueFormValues>({
    resolver: zodResolver(issueSchema),
    defaultValues: { departmentId: set.department?.id ?? "", note: "" },
  });
  const submit = handleSubmit((v) => {
    setFormError(null);
    issue.mutate(
      { set, ...v },
      {
        onSuccess: (s) => {
          toast(`${s.code} issued to ${s.issuedTo?.name ?? "the department"}`);
          onClose();
        },
        onError: (e) => setFormError(applyApiErrors(e, setError, ["departmentId", "note"])),
      },
    );
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Issue ${set.code}`}
      description={`${set.name}. Sterile until ${formatDate(set.sterileUntil, hospital.timezone)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cssd-issue-form" disabled={issue.isPending || set.expired}>
            Issue set
          </Button>
        </>
      }
    >
      <form id="cssd-issue-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {set.expired && (
          <Alert tone="warning" title="Past its sterile date">
            An expired set cannot be issued. Send it for sterilisation again.
          </Alert>
        )}
        {formError && (
          <Alert tone="warning" title="Set not issued">
            {formError}
          </Alert>
        )}
        <Field
          label="Issue to"
          htmlFor="cssd-issue-dept"
          required
          error={errors.departmentId?.message ?? (departments.error ? "The departments could not load. Close and try again." : undefined)}
          hint={departments.data?.data.length === 0 ? "No active department yet. Add one under Departments." : undefined}
        >
          <Select id="cssd-issue-dept" invalid={!!errors.departmentId} disabled={departments.isPending} {...register("departmentId")}>
            <option value="">{departments.isPending ? "Loading departments…" : "Choose a department"}</option>
            {departments.data?.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note (optional)" htmlFor="cssd-issue-note" hint="E.g. the theatre or case" error={errors.note?.message}>
          <Input id="cssd-issue-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function ReturnForm({ set, onClose }: { set: CssdSet; onClose: () => void }) {
  const giveBack = useReturnSet();
  const [formError, setFormError] = useState<string | null>(null);
  const recalled = set.status === "NEEDS_REPROCESSING";
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ReturnFormInput, unknown, ReturnFormValues>({ resolver: zodResolver(returnSchema), defaultValues: { note: "" } });
  const submit = handleSubmit((v) => {
    setFormError(null);
    giveBack.mutate(
      { set, ...v },
      {
        onSuccess: (s) => {
          toast(`${s.code} taken back for reprocessing`);
          onClose();
        },
        onError: (e) => setFormError(applyApiErrors(e, setError, ["note"])),
      },
    );
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Take back ${set.code}`}
      description={`${set.name}, from ${set.issuedTo?.name ?? "the department"}. It goes into the next cycle.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cssd-return-form" disabled={giveBack.isPending}>
            Take back set
          </Button>
        </>
      }
    >
      <form id="cssd-return-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {recalled && (
          <Alert tone="critical" title="Recalled set">
            Its load failed an indicator. Make sure it was not used on a patient, and tell the department lead if it was.
          </Alert>
        )}
        {formError && (
          <Alert tone="warning" title="Set not taken back">
            {formError}
          </Alert>
        )}
        <Field label="Note (optional)" htmlFor="cssd-return-note" hint="E.g. an instrument missing or damaged" error={errors.note?.message}>
          <Input id="cssd-return-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}
