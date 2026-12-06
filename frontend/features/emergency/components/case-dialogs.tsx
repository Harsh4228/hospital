"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { bedSuits, useBeds } from "@/features/beds";
import { usePatient } from "@/features/patients";
import { useActiveDepartments } from "@/features/settings";
import { useStaffList } from "@/features/staff";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAdmitCase, useCompleteDetails, useMarkNoteInError, useUpdateStatus } from "../hooks/use-emergency";
import {
  admitSchema,
  completeDetailsSchema,
  noteErrorSchema,
  statusSchema,
  type AdmitFormInput,
  type AdmitValues,
  type CompleteDetailsFormInput,
  type CompleteDetailsValues,
  type NoteErrorValues,
  type StatusFormInput,
  type StatusValues,
} from "../schemas/emergency-schemas";
import type { EmergencyCaseDetail, EmergencyNote } from "../types";

type Close = { onClose: () => void };

// Says why the doctor list is empty, so it is never silently blank.
function doctorsHint(doctors: { isPending: boolean; error: unknown; data?: unknown }, withLogin: number) {
  if (doctors.error) return "The list of doctors could not load.";
  if (!doctors.isPending && withLogin === 0) return "No active doctor has a login yet. Create one from the staff profile.";
  return undefined;
}

// Starting treatment names the treating doctor: the user when they are a doctor, else whoever
// they choose. A nurse or administrator who opens the case is not recorded as the doctor.
export function StartTreatmentDialog({ c, open, onClose }: { c: EmergencyCaseDetail; open: boolean } & Close) {
  const start = useUpdateStatus(c.id);
  const { userId } = useSessionInfo();
  const doctors = useStaffList({ page: 1, pageSize: 100, staffType: "DOCTOR", isActive: true, sort: "fullName" });
  const withLogin = doctors.data?.data.filter((d) => d.userId) ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const doctorId = chosen ?? (withLogin.some((d) => d.userId === userId) ? userId : "");
  const [error, setError] = useState<string | null>(null);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!doctorId) return setError("Choose the doctor treating the patient.");
    start.mutate(
      { status: "IN_TREATMENT", doctorId, disposition: null, dispositionNotes: null, version: c.version },
      {
        onSuccess: () => {
          toast("Treatment started");
          onClose();
        },
        onError: (e) => setError(e.message),
      },
    );
  };
  return (
    <Dialog open={open} onClose={onClose} title="Start treatment" footer={<Footer form="er-start" label="Start treatment" pending={start.isPending} onClose={onClose} />}>
      <form id="er-start" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {error && (
          <Alert tone="critical" title="Treatment not started">
            {error}
          </Alert>
        )}
        <Field label="Treating doctor" htmlFor="er-start-doctor" required hint={doctorsHint(doctors, withLogin.length)}>
          <Select id="er-start-doctor" value={doctorId} disabled={doctors.isPending} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{doctors.isPending ? "Loading doctors…" : "Choose a doctor"}</option>
            {withLogin.map((d) => (
              <option key={d.id} value={d.userId!}>
                {d.fullName}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

function Footer({ form, label, pending, onClose }: { form: string; label: string; pending: boolean } & Close) {
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" form={form} disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
    </>
  );
}

// The real name, sex, age and phone of a patient registered with placeholder details.
export function CompleteDetailsDialog({ c, open, onClose }: { c: EmergencyCaseDetail; open: boolean } & Close) {
  const save = useCompleteDetails(c.id);
  // Start from what the record already has: the sex and phone taken at quick registration would
  // otherwise be overwritten with "Not known" and nothing. The placeholder name is not kept.
  const patient = usePatient(c.patientId).data;
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CompleteDetailsFormInput, unknown, CompleteDetailsValues>({
    resolver: zodResolver(completeDetailsSchema),
    defaultValues: { firstName: "", lastName: "", gender: "UNKNOWN", dateOfBirth: "", ageYears: "", phone: "" },
    values: patient
      ? {
          firstName: patient.firstName.startsWith("Unknown ") ? "" : patient.firstName,
          lastName: patient.lastName ?? "",
          gender: patient.gender,
          dateOfBirth: "",
          ageYears: "",
          phone: patient.phone ?? "",
        }
      : undefined,
    resetOptions: { keepDirtyValues: true },
  });
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { ...values, version: c.version },
      {
        onSuccess: () => {
          toast("Details saved");
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["firstName", "lastName", "gender", "dateOfBirth", "ageYears", "phone"])),
      },
    );
  });
  return (
    <Dialog open={open} onClose={onClose} title="Complete details" description="Saved on the patient record." footer={<Footer form="er-details" label="Save details" pending={save.isPending} onClose={onClose} />}>
      <form id="er-details" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not saved">
              {formError}
            </Alert>
          </div>
        )}
        <Field label="First name" htmlFor="cd-first" required error={errors.firstName?.message}>
          <Input id="cd-first" invalid={!!errors.firstName} {...register("firstName")} />
        </Field>
        <Field label="Last name" htmlFor="cd-last" error={errors.lastName?.message}>
          <Input id="cd-last" invalid={!!errors.lastName} {...register("lastName")} />
        </Field>
        <Field label="Sex" htmlFor="cd-gender" required error={errors.gender?.message}>
          <Select id="cd-gender" invalid={!!errors.gender} {...register("gender")}>
            <option value="UNKNOWN">Not known</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
            <option value="OTHER">Other</option>
          </Select>
        </Field>
        <Field label="Date of birth (optional)" htmlFor="cd-dob" hint="If known. Leave both empty to keep what the record has." error={errors.dateOfBirth?.message}>
          <DatePicker id="cd-dob" className="font-mono" invalid={!!errors.dateOfBirth} {...register("dateOfBirth")} />
        </Field>
        <Field label="Or age in years (optional)" htmlFor="cd-age" hint="A guess is fine when the date is not known" error={errors.ageYears?.message}>
          <Input id="cd-age" inputMode="numeric" className="font-mono" invalid={!!errors.ageYears} {...register("ageYears")} />
        </Field>
        <Field label="Phone" htmlFor="cd-phone" hint="Details stay incomplete until there is a phone." error={errors.phone?.message} className="sm:col-span-2">
          <Input id="cd-phone" inputMode="tel" className="font-mono" invalid={!!errors.phone} {...register("phone")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Discharge or transfer: the case closes and cannot reopen.
export function LeaveDialog({ c, status, onClose }: { c: EmergencyCaseDetail; status: "DISCHARGED" | "TRANSFERRED" | null } & Close) {
  const save = useUpdateStatus(c.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<StatusFormInput, unknown, StatusValues>({
    resolver: zodResolver(statusSchema),
    values: { status: status ?? "DISCHARGED", disposition: "", dispositionNotes: "" },
  });
  const discharge = status === "DISCHARGED";
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { ...values, version: c.version },
      {
        onSuccess: () => {
          toast(discharge ? "Patient discharged" : "Patient transferred");
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["disposition", "dispositionNotes"])),
      },
    );
  });
  return (
    <Dialog
      open={status !== null}
      onClose={onClose}
      title={discharge ? "Discharge patient" : "Transfer patient"}
      description="The case closes and cannot reopen."
      footer={<Footer form="er-leave" label={discharge ? "Discharge patient" : "Transfer patient"} pending={save.isPending} onClose={onClose} />}
    >
      <form id="er-leave" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not saved">
            {formError}
          </Alert>
        )}
        <Field label={discharge ? "How they left" : "Sent to"} htmlFor="er-disposition" required error={errors.disposition?.message}>
          <Input id="er-disposition" placeholder={discharge ? "Sent home with advice" : "City Heart Institute"} invalid={!!errors.disposition} {...register("disposition")} />
        </Field>
        <Field label="Notes (optional)" htmlFor="er-disposition-notes" error={errors.dispositionNotes?.message}>
          <Input id="er-disposition-notes" invalid={!!errors.dispositionNotes} {...register("dispositionNotes")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Admitting goes through IPD: it creates the admission on a free bed and closes the case.
export function AdmitDialog({ c, open, onClose }: { c: EmergencyCaseDetail; open: boolean } & Close) {
  const admit = useAdmitCase(c.id);
  const doctors = useStaffList({ page: 1, pageSize: 100, staffType: "DOCTOR", isActive: true, sort: "fullName" });
  const beds = useBeds({ status: "FREE" });
  // Only beds whose ward takes this patient (any ward while their gender is not known).
  const patient = usePatient(c.patientId);
  const suitableBeds = (beds.data?.data ?? []).filter((b) => bedSuits(b, patient.data?.gender));
  const departments = useActiveDepartments();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AdmitFormInput, unknown, AdmitValues>({
    resolver: zodResolver(admitSchema),
    defaultValues: { admittingDoctorId: "", bedId: "", departmentId: "", reason: c.chiefComplaint },
  });
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    admit.mutate(
      { ...values, version: c.version },
      {
        onSuccess: () => {
          toast("Patient admitted");
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["admittingDoctorId", "bedId", "departmentId", "reason"])),
      },
    );
  });
  const withLogin = doctors.data?.data.filter((d) => d.userId) ?? [];
  return (
    <Dialog open={open} onClose={onClose} title="Admit patient" description="Creates the IPD admission and closes the emergency case." footer={<Footer form="er-admit" label="Admit patient" pending={admit.isPending} onClose={onClose} />}>
      <form id="er-admit" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not admitted">
              {formError}
            </Alert>
          </div>
        )}
        <Field label="Admitting doctor" htmlFor="er-doctor" required error={errors.admittingDoctorId?.message} hint={doctorsHint(doctors, withLogin.length)}>
          <Select id="er-doctor" invalid={!!errors.admittingDoctorId} disabled={doctors.isPending} {...register("admittingDoctorId")}>
            <option value="">{doctors.isPending ? "Loading doctors…" : "Choose a doctor"}</option>
            {withLogin.map((d) => (
              <option key={d.id} value={d.userId!}>
                {d.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Bed" htmlFor="er-bed" required error={errors.bedId?.message} hint={beds.error ? "The list of free beds could not load." : undefined}>
          <Select id="er-bed" invalid={!!errors.bedId} className="font-mono" disabled={beds.isPending} {...register("bedId")}>
            <option value="">{beds.isPending ? "Loading beds…" : suitableBeds.length === 0 ? "No free bed" : "Choose a free bed"}</option>
            {suitableBeds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} · {b.wardName}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Department (optional)"
          htmlFor="er-dept"
          error={errors.departmentId?.message}
          hint={departments.error ? "The list of departments could not load." : undefined}
          className="sm:col-span-2"
        >
          <Select id="er-dept" invalid={!!errors.departmentId} {...register("departmentId")}>
            <option value="">No department</option>
            {departments.data?.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason for admission" htmlFor="er-reason" required error={errors.reason?.message} className="sm:col-span-2">
          <Input id="er-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// A wrong note is never deleted: it stays, marked, with the reason.
export function NoteErrorDialog({ caseId, note, onClose }: { caseId: string; note: EmergencyNote | null } & Close) {
  const mark = useMarkNoteInError(caseId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NoteErrorValues>({ resolver: zodResolver(noteErrorSchema), defaultValues: { reason: "" } });
  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };
  const onSubmit = handleSubmit(({ reason }) => {
    if (!note) return;
    setFormError(null);
    mark.mutate(
      { noteId: note.id, reason, version: note.version },
      {
        onSuccess: () => {
          toast("Note marked entered in error");
          close();
        },
        onError: (error) => setFormError(error.message),
      },
    );
  });
  return (
    <Dialog open={note !== null} onClose={close} title="Mark note entered in error" description="The note stays on the record, marked, with your reason." footer={<Footer form="er-note-error" label="Mark in error" pending={mark.isPending} onClose={close} />}>
      <form id="er-note-error" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not saved">
            {formError}
          </Alert>
        )}
        {note && <p className="rounded-sm border border-border bg-ground p-3">{note.note}</p>}
        <Field label="Why it is wrong" htmlFor="er-note-reason" required error={errors.reason?.message}>
          <Input id="er-note-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}
