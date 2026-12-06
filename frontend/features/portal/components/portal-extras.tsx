"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { SkeletonList } from "@/shared/components/skeleton";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { Tabs } from "@/shared/components/tabs";
import { formatClock12, formatDate, formatDay, todayIn } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import {
  useBook,
  useBookings,
  useCancelBooking,
  useDepartments,
  useDischargeSummaries,
  useDoctors,
  useFamily,
  useLabReport,
  useLabReports,
  usePrescriptions,
  useRequestFamily,
  useSendFeedback,
  useSlots,
} from "../hooks/use-portal-extras";
import {
  bookingSchema,
  bookingToBody,
  familySchema,
  feedbackSchema,
  feedbackToBody,
  type BookingInput,
  type FamilyInput,
  type FeedbackFormInput,
  type FeedbackFormValues,
} from "../schemas/portal-schemas";
import { CATEGORY_LABELS, type FamilyLinkStatus } from "../types";

type Tab = "book" | "lab" | "prescriptions" | "discharge" | "feedback" | "family";

const FAMILY_STATUS: Record<FamilyLinkStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Waiting for the hospital", tone: "warning" },
  APPROVED: { label: "Linked", tone: "success" },
  REJECTED: { label: "Not approved", tone: "neutral" },
  REVOKED: { label: "Switched off", tone: "neutral" },
};

const FLAG_WORDS = { NORMAL: "Normal", L: "Low", H: "High", LL: "Very low", HH: "Very high" } as const;

function Empty({ children }: { children: string }) {
  return <p className="text-ink-muted">{children}</p>;
}

function ErrorText({ error }: { error: Error | null }) {
  return error ? (
    <Alert tone="critical" title="Could not load">
      {error.message}
    </Alert>
  ) : null;
}

// ---- Booking ----

function BookForm({ timezone, patientId }: { timezone: string; patientId?: string }) {
  const book = useBook();
  const departments = useDepartments();
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<BookingInput>({ resolver: zodResolver(bookingSchema), defaultValues: { departmentId: "", date: "", doctorId: "", time: "", reason: "" } });
  const [departmentId, date, doctorId, time] = useWatch({ control, name: ["departmentId", "date", "doctorId", "time"] });
  const doctors = useDoctors(date, departmentId);
  const slots = useSlots(doctorId, date);

  const submit = handleSubmit((values) =>
    book.mutate(bookingToBody(bookingSchema.parse(values), patientId), {
      onSuccess: (b) => {
        toast(`Booked: token ${b.tokenNumber}`);
        reset();
      },
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {book.error && (
        <Alert tone="critical" title="Not booked">
          {book.error.message}
        </Alert>
      )}
      <Field label="Department" htmlFor="book-dept">
        <Select id="book-dept" {...register("departmentId", { onChange: () => setValue("doctorId", "") })}>
          <option value="">Any department</option>
          {departments.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Day" htmlFor="book-date" required error={errors.date?.message}>
        <DatePicker id="book-date" min={todayIn(timezone)} invalid={!!errors.date} {...register("date", { onChange: () => setValue("time", "") })} />
      </Field>
      <Field label="Doctor" htmlFor="book-doctor" required error={errors.doctorId?.message}>
        <Select id="book-doctor" disabled={!date} invalid={!!errors.doctorId} {...register("doctorId", { onChange: () => setValue("time", "") })}>
          <option value="">{date ? "Choose a doctor" : "Choose a day first"}</option>
          {doctors.data
            ?.filter((d) => !d.onLeave)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
                {d.specialty ? `, ${d.specialty}` : ""} ({d.freeSlots} free)
              </option>
            ))}
        </Select>
      </Field>
      {doctorId && date && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-label font-medium">Time</legend>
          {slots.isPending ? (
            <SkeletonList />
          ) : slots.data && slots.data.slots.some((s) => s.available) ? (
            <div className="flex flex-wrap gap-2">
              {slots.data.slots
                .filter((s) => s.available)
                .map((s) => (
                  <Button
                    key={s.time}
                    type="button"
                    size="sm"
                    variant={time === s.time ? "primary" : "secondary"}
                    aria-pressed={time === s.time}
                    onClick={() => setValue("time", s.time, { shouldValidate: true })}
                  >
                    {formatClock12(s.time)}
                  </Button>
                ))}
            </div>
          ) : (
            <Empty>No free times that day. Try another day.</Empty>
          )}
        </fieldset>
      )}
      {errors.time && <p className="text-label text-critical">{errors.time.message}</p>}
      <Field label="Reason for the visit" htmlFor="book-reason" hint="Optional" error={errors.reason?.message}>
        <Input id="book-reason" {...register("reason")} />
      </Field>
      <div>
        <Button type="submit" disabled={book.isPending}>
          {book.isPending ? "Booking…" : "Book appointment"}
        </Button>
      </div>
    </form>
  );
}

function Bookings({ patientId }: { patientId?: string }) {
  const bookings = useBookings(patientId);
  const cancel = useCancelBooking(patientId);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  if (bookings.isPending) return <SkeletonList />;
  if (bookings.error) return <ErrorText error={bookings.error} />;
  if (bookings.data.length === 0) return <Empty>No coming appointments.</Empty>;
  return (
    <div className="flex flex-col gap-2">
      {cancel.error && (
        <Alert tone="critical" title="Not cancelled">
          {cancel.error.message}
        </Alert>
      )}
      <ul className="flex flex-col divide-y divide-border">
        {bookings.data.map((b) => (
          <li key={b.id} className="flex flex-col gap-2 py-2">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="font-mono">
                  {formatDay(b.date)}
                  {b.time ? ` ${formatClock12(b.time)}` : ""}
                </span>{" "}
                with {b.doctorName ?? "the doctor"} · token <span className="font-mono">{b.tokenNumber}</span>
              </span>
              {b.canCancel && cancelling !== b.id && (
                <Button size="sm" variant="ghost" onClick={() => setCancelling(b.id)}>
                  Cancel appointment
                </Button>
              )}
            </span>
            {cancelling === b.id && (
              <span className="flex flex-wrap items-end gap-2">
                <Field label="Why are you cancelling?" htmlFor={`cancel-${b.id}`}>
                  <Input id={`cancel-${b.id}`} value={reason} onChange={(e) => setReason(e.target.value)} />
                </Field>
                <Button
                  size="sm"
                  disabled={cancel.isPending || reason.trim().length < 3}
                  onClick={() =>
                    cancel.mutate(
                      { id: b.id, reason: reason.trim() },
                      {
                        onSuccess: () => {
                          toast("Appointment cancelled");
                          setCancelling(null);
                          setReason("");
                        },
                      },
                    )
                  }
                >
                  Confirm cancel
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCancelling(null)}>
                  Keep it
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- Records ----

function LabReports({ timezone, patientId }: { timezone: string; patientId?: string }) {
  const reports = useLabReports(patientId);
  const [open, setOpen] = useState<string | null>(null);
  const report = useLabReport(open, patientId);
  if (reports.isPending) return <SkeletonList />;
  if (reports.error) return <ErrorText error={reports.error} />;
  if (reports.data.length === 0) return <Empty>No lab reports ready yet. Reports show here once the lab has checked them.</Empty>;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {reports.data.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 py-2">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-mono">{r.orderNumber}</span> · {formatDate(r.verifiedAt, timezone)} · {r.testCount} test{r.testCount === 1 ? "" : "s"}
              {r.hasAbnormal ? " · some results outside the usual range" : ""}
            </span>
            <Button size="sm" variant="secondary" onClick={() => setOpen(open === r.id ? null : r.id)}>
              {open === r.id ? "Hide report" : "View report"}
            </Button>
          </span>
          {open === r.id &&
            (report.isPending ? (
              <SkeletonList />
            ) : report.data ? (
              report.data.tests.map((t) => (
                <table key={t.name} className="w-full text-left text-label">
                  <caption className="py-1 text-left font-medium">{t.name}</caption>
                  <tbody>
                    {t.results.map((res) => (
                      <tr key={res.name} className="border-t border-border">
                        <td className="py-1">{res.name}</td>
                        <td className="py-1 font-mono">
                          {res.value} {res.unit ?? ""}
                        </td>
                        <td className="py-1 text-ink-muted">{res.referenceRange ? `Usual: ${res.referenceRange}` : ""}</td>
                        <td className="py-1">{res.flag ? FLAG_WORDS[res.flag] : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))
            ) : (
              <ErrorText error={report.error} />
            ))}
        </li>
      ))}
    </ul>
  );
}

function Prescriptions({ timezone, patientId }: { timezone: string; patientId?: string }) {
  const list = usePrescriptions(patientId);
  if (list.isPending) return <SkeletonList />;
  if (list.error) return <ErrorText error={list.error} />;
  if (list.data.length === 0) return <Empty>No prescriptions yet.</Empty>;
  return (
    <div className="flex flex-col gap-4">
      {list.data.map((p) => (
        <section key={p.visitId} aria-label={`Visit ${p.visitNumber}`} className="rounded-sm border border-border p-3">
          <p className="font-medium">
            {formatDate(p.date, timezone)} with {p.doctorName ?? "the doctor"}
          </p>
          {p.diagnosis && <p className="text-label">Diagnosis: {p.diagnosis}</p>}
          {p.medicines.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-label">
              {p.medicines.map((m, i) => (
                <li key={i}>
                  {m.medicine}: {m.dose}, {m.frequency}, for {m.duration}
                  {m.instructions ? ` (${m.instructions})` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-label text-ink-muted">No medicines.</p>
          )}
          {p.advice && <p className="mt-2 text-label">Advice: {p.advice}</p>}
          {p.followUpDate && <p className="text-label">Come back on {formatDay(p.followUpDate)}</p>}
        </section>
      ))}
    </div>
  );
}

function DischargeSummaries({ timezone, patientId }: { timezone: string; patientId?: string }) {
  const list = useDischargeSummaries(patientId);
  if (list.isPending) return <SkeletonList />;
  if (list.error) return <ErrorText error={list.error} />;
  if (list.data.length === 0) return <Empty>No discharge summaries.</Empty>;
  return (
    <div className="flex flex-col gap-4">
      {list.data.map((d) => (
        <section key={d.admissionNumber} aria-label={`Stay ${d.admissionNumber}`} className="flex flex-col gap-1 rounded-sm border border-border p-3 text-label">
          <p className="text-body font-medium">
            Stay from {formatDate(d.admittedAt, timezone)} to {formatDate(d.dischargedAt, timezone)}
            {d.departmentName ? `, ${d.departmentName}` : ""}
          </p>
          <p>Diagnosis: {d.finalDiagnosis}</p>
          <p>Treatment: {d.treatmentGiven}</p>
          <p>Condition when you went home: {d.conditionAtDischarge}</p>
          {d.medicinesAdvice && <p>Medicines: {d.medicinesAdvice}</p>}
          {d.followUpAdvice && <p>Follow-up: {d.followUpAdvice}</p>}
          <p className="text-ink-muted">Signed by {d.signedByName}</p>
        </section>
      ))}
    </div>
  );
}

// ---- Feedback ----

function FeedbackForm({ patientId }: { patientId?: string }) {
  const send = useSendFeedback();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FeedbackFormInput, unknown, FeedbackFormValues>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: { kind: "FEEDBACK", category: "" as FeedbackFormInput["category"], rating: "", comment: "" },
  });
  const submit = handleSubmit((values) =>
    send.mutate(feedbackToBody(values, patientId), {
      onSuccess: () => {
        toast("Thank you. We have your message.");
        reset();
      },
    }),
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {send.error && (
        <Alert tone="critical" title="Not sent">
          {send.error.message}
        </Alert>
      )}
      <Field label="Is this feedback or a complaint?" htmlFor="fb-kind">
        <Select id="fb-kind" {...register("kind")}>
          <option value="FEEDBACK">Feedback</option>
          <option value="COMPLAINT">Complaint</option>
        </Select>
      </Field>
      <Field label="What is it about?" htmlFor="fb-category" required error={errors.category?.message}>
        <Select id="fb-category" invalid={!!errors.category} {...register("category")}>
          <option value="">Choose</option>
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Your rating (1 is poor, 5 is excellent)" htmlFor="fb-rating" required error={errors.rating?.message}>
        <Select id="fb-rating" invalid={!!errors.rating} {...register("rating")}>
          <option value="">Choose</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={String(n)}>
              {n} of 5
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tell us more" htmlFor="fb-comment" hint="Optional" error={errors.comment?.message}>
        <Textarea id="fb-comment" {...register("comment")} />
      </Field>
      <div>
        <Button type="submit" disabled={send.isPending}>
          Send
        </Button>
      </div>
    </form>
  );
}

// ---- Family ----

function Family() {
  const family = useFamily();
  const ask = useRequestFamily();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FamilyInput>({ resolver: zodResolver(familySchema), defaultValues: { mrn: "", dateOfBirth: "", relation: "" } });
  const submit = handleSubmit((values) =>
    ask.mutate(familySchema.parse(values), {
      onSuccess: () => {
        toast("Asked. The hospital will check and approve it.");
        reset();
      },
    }),
  );
  return (
    <div className="flex flex-col gap-6">
      {family.data && family.data.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {family.data.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {f.member.fullName} ({f.relation})
              </span>
              <StatusPill tone={FAMILY_STATUS[f.status].tone}>{FAMILY_STATUS[f.status].label}</StatusPill>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="text-ink-muted">To see a family member&apos;s records, give their hospital number and date of birth. The hospital checks and approves it first.</p>
        {ask.error && (
          <Alert tone="critical" title="Not asked">
            {ask.error.message}
          </Alert>
        )}
        <Field label="Their hospital number (MRN)" htmlFor="fam-mrn" required error={errors.mrn?.message}>
          <Input id="fam-mrn" className="font-mono" invalid={!!errors.mrn} {...register("mrn")} />
        </Field>
        <Field label="Their date of birth" htmlFor="fam-dob" required error={errors.dateOfBirth?.message}>
          <DatePicker id="fam-dob" invalid={!!errors.dateOfBirth} {...register("dateOfBirth")} />
        </Field>
        <Field label="How are you related?" htmlFor="fam-relation" required hint="For example: son, mother" error={errors.relation?.message}>
          <Input id="fam-relation" invalid={!!errors.relation} {...register("relation")} />
        </Field>
        <div>
          <Button type="submit" disabled={ask.isPending}>
            Ask to link
          </Button>
        </div>
      </form>
    </div>
  );
}

// Booking, records, feedback and family for the patient, inside their portal view. "Whose
// records" switches to an approved family member.
export function PortalExtras({ timezone, ownName }: { timezone: string; ownName: string }) {
  const [tab, setTab] = useState<Tab>("book");
  const [patientId, setPatientId] = useState("");
  const family = useFamily();
  const linked = family.data?.filter((f) => f.status === "APPROVED") ?? [];
  const who = patientId || undefined;
  return (
    <Card title="Appointments and records">
      <div className="flex flex-col gap-4">
        {linked.length > 0 && (
          <Field label="Whose records" htmlFor="portal-who">
            <Select id="portal-who" className="max-w-sm" value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              <option value="">{ownName} (you)</option>
              {linked.map((f) => (
                <option key={f.member.id} value={f.member.id}>
                  {f.member.fullName} ({f.relation})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Tabs
          label="Appointments and records"
          active={tab}
          onChange={setTab}
          tabs={[
            {
              key: "book",
              label: "Book a visit",
              content: (
                <div className="flex flex-col gap-6">
                  <Bookings key={`b-${who}`} patientId={who} />
                  <BookForm key={`f-${who}`} timezone={timezone} patientId={who} />
                </div>
              ),
            },
            { key: "lab", label: "Lab reports", content: <LabReports timezone={timezone} patientId={who} /> },
            { key: "prescriptions", label: "Prescriptions", content: <Prescriptions timezone={timezone} patientId={who} /> },
            { key: "discharge", label: "Discharge summaries", content: <DischargeSummaries timezone={timezone} patientId={who} /> },
            { key: "feedback", label: "Feedback", content: <FeedbackForm patientId={who} /> },
            { key: "family", label: "Family", content: <Family /> },
          ]}
        />
      </div>
    </Card>
  );
}
