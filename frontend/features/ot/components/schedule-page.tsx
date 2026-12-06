"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { useStaffList } from "@/features/staff";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useBookSurgery, useOtSchedule, useTheatres } from "../hooks/use-ot";
import { bookingSchema, toBookingBody, type BookingFormInput, type BookingFormValues } from "../schemas/ot-schemas";
import { ANAESTHESIA_LABELS, ANAESTHESIA_TYPES, PRIORITY_LABELS, PRIORITIES, SURGERY_STATUS, type OtSurgery } from "../types";

const clock = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso));

function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

// A doctor, searched on the server: a hospital can have more doctors than one page of 100.
function DoctorPicker({ id, value, onChange, onBlur, invalid }: { id: string; value: string; onChange: (value: string) => void; onBlur: () => void; invalid: boolean }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<{ id: string; label: string } | null>(null);
  const debounced = useDebouncedValue(search.trim());
  const doctors = useStaffList({ page: 1, pageSize: 20, staffType: "DOCTOR", isActive: true, sort: "fullName", search: debounced || undefined });
  const options = (doctors.data?.data ?? []).map((d) => ({ value: d.id, label: d.fullName, caption: d.specialty ?? d.department?.name ?? undefined }));
  const empty = doctors.error ? "The list of doctors could not load." : debounced ? "No doctor found" : "No active doctor yet. Add one in Staff.";
  return (
    <Combobox
      id={id}
      value={value}
      onChange={(next) => {
        const option = options.find((o) => o.value === next);
        setPicked(option ? { id: option.value, label: option.label } : null);
        onChange(next);
      }}
      onBlur={onBlur}
      onSearchChange={setSearch}
      selectedLabel={picked?.id === value ? picked.label : undefined}
      options={options}
      loading={doctors.isPending}
      invalid={invalid}
      placeholder="Search doctors"
      emptyMessage={empty}
    />
  );
}

function BookSurgeryDialog({ open, onClose, day }: { open: boolean; onClose: () => void; day: string }) {
  const router = useRouter();
  const book = useBookSurgery();
  const theatres = useTheatres();
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<BookingFormInput, unknown, BookingFormValues>({
    resolver: zodResolver(bookingSchema),
    defaultValues: { theatreId: "", surgeonId: "", anaesthetistId: "", procedureName: "", anaesthesiaType: "", priority: "ELECTIVE", plannedStart: `${day}T09:00`, plannedMinutes: "60" },
  });

  const submit = handleSubmit((values) => {
    if (!patient) return;
    setFormError(null);
    book.mutate(toBookingBody(values, patient.id), {
      onSuccess: (s) => {
        toast(`Surgery ${s.surgeryNumber} booked`);
        onClose();
        router.push(`/ot/${s.id}`);
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["theatreId", "surgeonId", "anaesthetistId", "procedureName", "plannedStart", "plannedMinutes"])),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Book a surgery"
      description="The theatre must be free for the whole planned time."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="book-surgery" disabled={!patient || book.isPending}>
            Book surgery
          </Button>
        </>
      }
    >
      {!patient ? (
        <PatientPicker title="Which patient is the surgery for?" onPick={setPatient} />
      ) : (
        <form id="book-surgery" onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p className="flex flex-wrap items-center gap-2">
            For <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
            <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
              Change patient
            </Button>
          </p>
          {formError && (
            <Alert tone="warning" title="Not booked">
              {formError}
            </Alert>
          )}
          <Field label="Procedure" htmlFor="srg-procedure" required error={errors.procedureName?.message}>
            <Input id="srg-procedure" maxLength={200} invalid={!!errors.procedureName} {...register("procedureName")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Surgeon" htmlFor="srg-surgeon" required error={errors.surgeonId?.message}>
              <Controller
                control={control}
                name="surgeonId"
                render={({ field }) => (
                  <DoctorPicker id="srg-surgeon" value={field.value} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.surgeonId} />
                )}
              />
            </Field>
            <Field label="Anaesthetist" htmlFor="srg-anaes" error={errors.anaesthetistId?.message}>
              <Controller
                control={control}
                name="anaesthetistId"
                render={({ field }) => (
                  <DoctorPicker id="srg-anaes" value={field.value ?? ""} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.anaesthetistId} />
                )}
              />
            </Field>
            <Field
              label="Theatre"
              htmlFor="srg-theatre"
              required
              error={errors.theatreId?.message ?? (theatres.error ? "The theatres could not load. Close and try again." : undefined)}
              hint={theatres.data?.length === 0 ? "No active theatre yet. Add one under Theatres." : undefined}
            >
              <Select id="srg-theatre" invalid={!!errors.theatreId} disabled={theatres.isPending} {...register("theatreId")}>
                <option value="">{theatres.isPending ? "Loading theatres…" : "Choose a theatre"}</option>
                {theatres.data?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Anaesthesia" htmlFor="srg-anaes-type">
              <Select id="srg-anaes-type" {...register("anaesthesiaType")}>
                <option value="">Decide later</option>
                {ANAESTHESIA_TYPES.map((a) => (
                  <option key={a} value={a}>
                    {ANAESTHESIA_LABELS[a]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start" htmlFor="srg-start" required error={errors.plannedStart?.message}>
              <DateTimePicker id="srg-start" className="font-mono" invalid={!!errors.plannedStart} {...register("plannedStart")} />
            </Field>
            <Field label="Planned minutes" htmlFor="srg-minutes" required error={errors.plannedMinutes?.message}>
              <Input id="srg-minutes" inputMode="numeric" className="font-mono" invalid={!!errors.plannedMinutes} {...register("plannedMinutes")} />
            </Field>
            <Field label="Priority" htmlFor="srg-priority">
              <Select id="srg-priority" {...register("priority")}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </form>
      )}
    </Dialog>
  );
}

// 07:00 to 21:00 by default; the range grows to fit any booking outside it.
function hourRange(surgeries: OtSurgery[], timeZone: string) {
  const hourOf = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone }).format(new Date(iso)));
  let first = 7;
  let last = 21;
  for (const s of surgeries) {
    first = Math.min(first, hourOf(s.plannedStart));
    last = Math.max(last, Math.min(24, hourOf(s.plannedEnd) + 1));
  }
  return { first, last };
}

function minutesIntoDay(iso: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

const PX_PER_HOUR = 56;

// The day in theatres: one column per theatre, each booking a block from start to planned end.
export function OtSchedulePage() {
  const { hospital } = useSessionInfo();
  const today = todayIn(hospital.timezone);
  const [day, setDay] = useState(today);
  const [booking, setBooking] = useState(false);
  const canBook = usePermission("ot.schedule");
  const { data, isPending, error, isFetching } = useOtSchedule(day);

  const header = (
    <PageHeader
      title="Theatre schedule"
      description="Bookings by theatre. Open a booking for its safety checklist and notes."
      actions={
        canBook && (
          <Button onClick={() => setBooking(true)}>
            <Plus size={18} aria-hidden /> Book a surgery
          </Button>
        )
      }
    />
  );

  const dayPicker = (
    <div className="flex items-center gap-2">
      <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day">
        <ChevronLeft size={18} aria-hidden />
      </Button>
      <span className="min-w-40 text-center font-medium">{day === today ? `Today, ${formatDay(day)}` : formatDay(day)}</span>
      <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, 1))} aria-label="Next day">
        <ChevronRight size={18} aria-hidden />
      </Button>
      {day !== today && (
        <Button variant="ghost" size="sm" onClick={() => setDay(today)}>
          Today
        </Button>
      )}
      {isFetching && !isPending && <span className="text-label text-ink-muted">Updating…</span>}
    </div>
  );

  if (isPending)
    return (
      <div className="flex flex-col gap-6">
        {header}
        <ContentSkeleton />
      </div>
    );
  if (error || !data)
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Alert tone="warning" title="The schedule could not load">
          Try again in a moment.
        </Alert>
      </div>
    );

  const tz = data.timezone;
  const { first, last } = hourRange(data.surgeries, tz);
  const height = (last - first) * PX_PER_HOUR;
  const hours = Array.from({ length: last - first }, (_, i) => first + i);

  return (
    <div className="flex flex-col gap-6">
      {header}
      {dayPicker}
      {data.theatres.length === 0 ? (
        <Alert tone="info" title="No theatres set up">
          Add theatres in OT setup before booking surgeries.{" "}
          <Link href="/ot/theatres" className="text-primary hover:underline">
            Go to OT setup
          </Link>
        </Alert>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <div className="grid min-w-max" style={{ gridTemplateColumns: `56px repeat(${data.theatres.length}, minmax(200px, 1fr))` }}>
            <div className="border-b border-border bg-surface-sunken" />
            {data.theatres.map((t) => (
              <div key={t.id} className="border-b border-l border-border bg-surface-sunken px-3 py-2">
                <span className="font-mono font-semibold">{t.code}</span> <span className="text-label text-ink-muted">{t.name}</span>
              </div>
            ))}
            <div className="relative" style={{ height }}>
              {hours.map((h) => (
                <span key={h} className="absolute right-2 font-mono text-label text-ink-muted" style={{ top: (h - first) * PX_PER_HOUR - 8 }}>
                  {String(h).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {data.theatres.map((t) => (
              <div key={t.id} className="relative border-l border-border" style={{ height }}>
                {hours.map((h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-border/60" style={{ top: (h - first) * PX_PER_HOUR }} />
                ))}
                {data.surgeries
                  .filter((s) => s.theatre.id === t.id)
                  .map((s) => {
                    const top = Math.max(0, ((minutesIntoDay(s.plannedStart, tz) - first * 60) / 60) * PX_PER_HOUR);
                    const blockHeight = Math.max(28, (s.plannedMinutes / 60) * PX_PER_HOUR - 4);
                    const st = SURGERY_STATUS[s.status];
                    const cancelled = s.status === "CANCELLED";
                    return (
                      <Link
                        key={s.id}
                        href={`/ot/${s.id}`}
                        className={`absolute inset-x-1 flex flex-col gap-0.5 overflow-hidden rounded-sm border px-2 py-1 text-label hover:border-primary focus-visible:outline-2 focus-visible:outline-primary ${
                          cancelled ? "border-border bg-surface text-ink-muted" : s.status === "IN_PROGRESS" ? "border-primary bg-primary-soft" : "border-border-strong bg-surface"
                        }`}
                        style={{ top, height: blockHeight }}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-mono">
                            {clock(s.plannedStart, tz)} to {clock(s.plannedEnd, tz)}
                          </span>
                          {s.priority === "EMERGENCY" && !cancelled && <StatusPill tone="warning">Emergency</StatusPill>}
                        </span>
                        <span className={`font-medium text-ink ${cancelled ? "line-through" : ""}`}>{s.procedureName}</span>
                        <span className="truncate">
                          {s.patient.fullName}, {s.surgeon.name}
                        </span>
                        <span>
                          <StatusPill tone={st.tone}>{st.label}</StatusPill>
                        </span>
                      </Link>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      )}
      {canBook && booking && <BookSurgeryDialog open={booking} onClose={() => setBooking(false)} day={day} />}
    </div>
  );
}

