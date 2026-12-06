"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Video } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useChangeStatus, useReschedule, useSendReminder } from "../hooks/use-appointments";
import { cancelSchema } from "../schemas/appointment-schemas";
import type { Appointment, StatusTarget } from "../types";
import { SlotPicker } from "./slot-picker";

const DONE_WORDS: Record<StatusTarget, string> = {
  CHECKED_IN: "checked in",
  IN_CONSULTATION: "called in",
  COMPLETED: "seen",
  NO_SHOW: "marked as not come",
  CANCELLED: "cancelled",
};

function CancelDialog({ appointment, open, onClose }: { appointment: Appointment; open: boolean; onClose: () => void }) {
  const change = useChangeStatus();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof cancelSchema>, unknown, z.output<typeof cancelSchema>>({ resolver: zodResolver(cancelSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    change.mutate(
      { id: appointment.id, status: "CANCELLED", reason, version: appointment.version },
      {
        onSuccess: () => {
          onClose();
          toast(`Token ${appointment.tokenNumber} cancelled`);
        },
      },
    ),
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Cancel ${appointment.patient.fullName}'s appointment?`}
      description="The appointment is kept, marked cancelled with your reason. Its slot is free again."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" type="submit" form="appt-cancel-form" disabled={change.isPending}>
            Cancel appointment
          </Button>
        </>
      }
    >
      <form id="appt-cancel-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {change.error && (
          <Alert tone="critical" title="Not cancelled">
            {change.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="appt-cancel-reason" required error={errors.reason?.message}>
          <Input id="appt-cancel-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

function RescheduleDialog({ appointment, open, onClose }: { appointment: Appointment; open: boolean; onClose: () => void }) {
  const reschedule = useReschedule();
  const [date, setDate] = useState(appointment.date);
  const [time, setTime] = useState("");
  const close = () => {
    reschedule.reset();
    setTime("");
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Move ${appointment.patient.fullName}'s appointment`}
      description={`Now ${formatDay(appointment.date)} at ${appointment.time} with ${appointment.doctor.name}.`}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!time || reschedule.isPending}
            onClick={() =>
              reschedule.mutate(
                { id: appointment.id, date, time, version: appointment.version },
                {
                  onSuccess: (a) => {
                    close();
                    toast(`Moved to ${formatDay(a.date)} at ${a.time}, token ${a.tokenNumber}`);
                  },
                },
              )
            }
          >
            Move appointment
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {reschedule.error && (
          <Alert tone="critical" title="Not moved">
            {reschedule.error.message}
          </Alert>
        )}
        <Field label="Day" htmlFor="resched-date">
          <DatePicker
            id="resched-date"
            className="max-w-48"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setTime("");
            }}
          />
        </Field>
        {date && <SlotPicker doctorId={appointment.doctor.id} date={date} value={time} onChange={setTime} />}
      </div>
    </Dialog>
  );
}

// The next steps for one appointment, as buttons, for the people allowed to take them: the desk
// checks in, moves, cancels and marks no-shows; the doctor calls in and completes.
export function AppointmentActions({ appointment }: { appointment: Appointment }) {
  const canBook = usePermission("appointments.book");
  const canConsult = usePermission("appointments.consult");
  const canOpdConsult = usePermission("opd.consult");
  const change = useChangeStatus();
  const remind = useSendReminder();
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const a = appointment;
  const step = (status: StatusTarget) =>
    change.mutate({ id: a.id, status, reason: null, version: a.version }, { onSuccess: () => toast(`Token ${a.tokenNumber} ${DONE_WORDS[status]}`) });
  // When the row was shown: "Did not come" appears once the slot time has passed (the API checks too).
  const [shownAt] = useState(() => Date.now());
  const past = a.startAt !== null && new Date(a.startAt).getTime() < shownAt;

  return (
    <div className="flex flex-wrap justify-end gap-1">
      {a.mode === "TELECONSULT" && a.videoLink && (a.status === "BOOKED" || a.status === "CHECKED_IN" || a.status === "IN_CONSULTATION") && (
        <a href={a.videoLink} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
          <Video size={16} aria-hidden /> Join video
        </a>
      )}
      {a.status === "BOOKED" && canBook && (
        <>
          <Button size="sm" variant="secondary" disabled={change.isPending} onClick={() => step("CHECKED_IN")}>
            Check in
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={remind.isPending}
            title={a.remindedAt ? `Last reminded ${formatDateTime(a.remindedAt)}` : undefined}
            onClick={() => remind.mutate(a.id, { onSuccess: () => toast(`Reminder queued for token ${a.tokenNumber}`) })}
          >
            {a.remindedAt ? "Remind again" : "Send reminder"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMoving(true)}>
            Move
          </Button>
          {past && (
            <Button size="sm" variant="ghost" disabled={change.isPending} onClick={() => step("NO_SHOW")}>
              Did not come
            </Button>
          )}
        </>
      )}
      {a.status === "CHECKED_IN" && canConsult && (
        <Button size="sm" disabled={change.isPending} onClick={() => step("IN_CONSULTATION")}>
          Call in
        </Button>
      )}
      {a.status === "IN_CONSULTATION" &&
        (canOpdConsult ? (
          <Link href={`/opd/consult/${a.id}`} className={buttonClass("primary", "sm")}>
            Open consultation
          </Link>
        ) : canConsult ? (
          <Button size="sm" disabled={change.isPending} onClick={() => step("COMPLETED")}>
            Complete visit
          </Button>
        ) : null)}
      {(a.status === "BOOKED" || a.status === "CHECKED_IN") && canBook && (
        <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>
          Cancel
        </Button>
      )}
      {(change.error ?? remind.error) && (
        <span className="basis-full text-right text-caption text-critical">{(change.error ?? remind.error)!.message}</span>
      )}
      <CancelDialog appointment={a} open={cancelling} onClose={() => setCancelling(false)} />
      {a.status === "BOOKED" && <RescheduleDialog appointment={a} open={moving} onClose={() => setMoving(false)} />}
    </div>
  );
}
