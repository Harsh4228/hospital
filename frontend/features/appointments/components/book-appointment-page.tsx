"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarPlus, UserRoundCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { formatDay, todayIn } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useBookAppointment, useDoctorDays } from "../hooks/use-appointments";
import { bookingSchema, bookingToBody, type BookingFormInput, type BookingFormValues } from "../schemas/appointment-schemas";
import { APPOINTMENT_CHANNELS, CHANNEL_LABELS, VISIT_TYPE_LABELS, type DoctorDay } from "../types";
import { SlotPicker } from "./slot-picker";

const noSubscribe = () => () => {};

function doctorLine(d: DoctorDay) {
  if (d.onLeave) return "On leave";
  if (d.sessions.length === 0) return "Not working this day";
  const hours = d.sessions.map((s) => `${s.start}–${s.end}`).join(", ");
  return `${hours} · ${d.booked} of ${d.slots} booked${d.walkIns ? `, ${d.walkIns} walk-in${d.walkIns === 1 ? "" : "s"}` : ""}`;
}

function BookingForm({ patientId, today }: { patientId: string; today: string }) {
  const router = useRouter();
  const book = useBookAppointment();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors },
  } = useForm<BookingFormInput, unknown, BookingFormValues>({
    resolver: zodResolver(bookingSchema),
    defaultValues: {
      kind: "SCHEDULED",
      date: today,
      doctorId: "",
      time: "",
      visitType: "NEW",
      reason: "",
      note: "",
      channel: "FRONT_DESK",
      mode: "IN_PERSON",
      videoLink: "",
      notifyPatient: true,
    },
  });
  const [kind, date, doctorId, mode] = useWatch({ control, name: ["kind", "date", "doctorId", "mode"] });
  const doctors = useDoctorDays(date);
  const walkIn = kind === "WALK_IN";

  const submit = handleSubmit((values) => {
    setFormError(null);
    book.mutate(bookingToBody(values, patientId), {
      onSuccess: (a) => {
        toast(a.kind === "WALK_IN" ? `Token ${a.tokenNumber} with ${a.doctor.name}` : `Booked ${formatDay(a.date)} at ${a.time}, token ${a.tokenNumber}`);
        router.push(`/appointments?date=${a.date}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["doctorId", "date", "time", "visitType", "reason", "mode", "videoLink"])),
    });
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5 rounded-md border border-border bg-surface p-4 sm:p-6">
      {formError && (
        <Alert tone="critical" title="Not booked">
          {formError}
        </Alert>
      )}
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-section-title">What kind of visit</legend>
        <Controller
          control={control}
          name="kind"
          render={({ field }) => (
            <>
              <Button variant={field.value === "SCHEDULED" ? "primary" : "secondary"} aria-pressed={field.value === "SCHEDULED"} onClick={() => field.onChange("SCHEDULED")}>
                <CalendarPlus size={18} aria-hidden /> Book a time
              </Button>
              <Button
                variant={field.value === "WALK_IN" ? "primary" : "secondary"}
                aria-pressed={field.value === "WALK_IN"}
                onClick={() => {
                  field.onChange("WALK_IN");
                  setValue("date", today);
                  setValue("time", "");
                }}
              >
                <UserRoundCheck size={18} aria-hidden /> Walk-in now
              </Button>
            </>
          )}
        />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Day" htmlFor="appt-date" required error={errors.date?.message} hint={walkIn ? "Walk-ins join today's queue" : undefined}>
          <DatePicker
            id="appt-date"
            min={today}
            disabled={walkIn}
            invalid={!!errors.date}
            {...register("date", { onChange: () => setValue("time", "") })}
          />
        </Field>
        <Field label="Doctor" htmlFor="appt-doctor" required error={errors.doctorId?.message}>
          <Controller
            control={control}
            name="doctorId"
            render={({ field }) => (
              <Combobox
                id="appt-doctor"
                invalid={!!errors.doctorId}
                loading={doctors.isPending}
                placeholder="Type a doctor's name or department"
                emptyMessage={doctors.data?.length === 0 ? "No doctors set up. Add their schedules under Staff first." : "No doctor matches."}
                options={(doctors.data ?? []).map((d) => ({
                  value: d.id,
                  label: d.fullName,
                  caption: [d.department?.name ?? d.specialty, doctorLine(d)].filter(Boolean).join(" · "),
                  disabled: d.onLeave || d.sessions.length === 0,
                }))}
                {...field}
                onChange={(v) => {
                  field.onChange(v);
                  setValue("time", "");
                }}
              />
            )}
          />
        </Field>
      </div>
      {!walkIn && doctorId && date && (
        <Field label="Time" htmlFor="appt-time" required error={errors.time?.message}>
          <Controller control={control} name="time" render={({ field }) => <SlotPicker doctorId={doctorId} date={date} value={field.value} onChange={field.onChange} />} />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Visit" htmlFor="appt-visit" required>
          <Select id="appt-visit" {...register("visitType")}>
            {(["NEW", "FOLLOW_UP"] as const).map((v) => (
              <option key={v} value={v}>
                {VISIT_TYPE_LABELS[v]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason for the visit (optional)" htmlFor="appt-reason" hint="In the patient's words, for example: fever for 3 days" error={errors.reason?.message}>
          <Input id="appt-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </div>
      {!walkIn && (
        <div className="grid gap-4 sm:grid-cols-[12rem_12rem_1fr]">
          <Field label="Booked by" htmlFor="appt-channel" hint="How the patient asked for it">
            <Select id="appt-channel" {...register("channel")}>
              {APPOINTMENT_CHANNELS.filter((c) => c !== "WALK_IN").map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Seen" htmlFor="appt-mode" error={errors.mode?.message}>
            <Select id="appt-mode" {...register("mode")}>
              <option value="IN_PERSON">In person</option>
              <option value="TELECONSULT">By video call</option>
            </Select>
          </Field>
          {mode === "TELECONSULT" && (
            <Field
              label="Video link (optional)"
              htmlFor="appt-video"
              hint="Paste a Meet, Zoom or Jitsi link. Left empty, one is made if video calls are set up."
              error={errors.videoLink?.message}
            >
              <Input id="appt-video" type="url" inputMode="url" placeholder="https://" invalid={!!errors.videoLink} {...register("videoLink")} />
            </Field>
          )}
        </div>
      )}
      {!walkIn && (
        <Checkbox
          id="appt-notify"
          label="Send the patient an SMS confirmation"
          description="Saved in the message outbox; sent once SMS is connected."
          {...register("notifyPatient")}
        />
      )}
      <div>
        <Button type="submit" disabled={book.isPending}>
          {book.isPending ? "Saving…" : walkIn ? "Add to queue" : "Book appointment"}
        </Button>
      </div>
    </form>
  );
}

// Booking a visit, or adding a walk-in to today's queue. Started from a patient's record the page
// shows their banner (patientHeader); otherwise the patient is found first.
export function BookAppointmentPage({ patientId, patientHeader }: { patientId?: string; patientHeader?: ReactNode }) {
  const { hospital } = useSessionInfo();
  // Today is only known in the browser (Cache Components keep render free of the clock).
  const today = useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
  const [picked, setPicked] = useState<PickedPatient | null>(null);
  const forPatient = patientId ?? picked?.id;
  return (
    <>
      {patientId && patientHeader}
      <PageHeader title="Book appointment" description="A time with a doctor, or a walk-in for today. Each gets a token for the queue." />
      {!forPatient ? (
        <PatientPicker title="Who is the appointment for?" onPick={setPicked} />
      ) : (
        <>
          {picked && (
            <p className="flex flex-wrap items-center gap-2">
              For <span className="font-semibold">{picked.fullName}</span> <span className="font-mono text-label text-ink-muted">{picked.mrn}</span>
              <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
                Change patient
              </Button>
            </p>
          )}
          {today ? <BookingForm patientId={forPatient} today={today} /> : <ContentSkeleton />}
        </>
      )}
    </>
  );
}
