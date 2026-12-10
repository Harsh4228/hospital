"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input, Select } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useSetSchedule } from "../hooks/use-staff";
import { scheduleSchema, type ScheduleForm } from "../schemas/staff-schemas";
import { DAY_NAMES, type StaffProfile } from "../types";

export function StaffScheduleCard({ staff, canEdit }: { staff: StaffProfile; canEdit: boolean }) {
  const setSchedule = useSetSchedule(staff.id);
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const toForm = (): ScheduleForm => ({
    sessions: staff.schedule.map((s) => ({ dayOfWeek: String(s.dayOfWeek), startTime: s.startTime, endTime: s.endTime, slotMinutes: String(s.slotMinutes), room: s.room ?? "" })),
  });
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ScheduleForm>({ resolver: zodResolver(scheduleSchema), values: toForm() });
  const { fields, append, remove } = useFieldArray({ control, name: "sessions" });

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    setSchedule.mutate(
      {
        sessions: v.sessions.map((s) => ({ dayOfWeek: Number(s.dayOfWeek), startTime: s.startTime, endTime: s.endTime, slotMinutes: Number(s.slotMinutes), room: s.room.trim() || null })),
        version: staff.version,
      },
      { onSuccess: () => { setEditing(false); toast("Schedule saved"); }, onError: (e) => setFormError(applyApiErrors(e, setError, [])) },
    );
  });

  const byDay = DAY_NAMES.map((name, day) => ({ name, sessions: staff.schedule.filter((s) => s.dayOfWeek === day) }));

  return (
    <Card
      title="Weekly OPD schedule"
      description="When this doctor sees patients. Appointments are booked into these slots."
      action={
        canEdit &&
        !editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil size={16} aria-hidden /> Edit schedule
          </Button>
        )
      }
    >
      {editing ? (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
          {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
          {fields.length === 0 && <p className="text-ink-muted">No sessions. Add the first one.</p>}
          {fields.map((f, i) => {
            const e = errors.sessions?.[i];
            return (
              <div key={f.id} className="grid grid-cols-2 gap-2 rounded-sm border border-border p-3 sm:grid-cols-[140px_100px_100px_90px_1fr_auto]">
                <Field label="Day" htmlFor={`s-${i}-day`}>
                  <Select id={`s-${i}-day`} {...register(`sessions.${i}.dayOfWeek`)}>
                    {DAY_NAMES.map((d, n) => (
                      <option key={d} value={n}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="From" htmlFor={`s-${i}-start`} error={e?.startTime?.message}>
                  <Input id={`s-${i}-start`} type="time" className="font-mono" invalid={!!e?.startTime} {...register(`sessions.${i}.startTime`)} />
                </Field>
                <Field label="To" htmlFor={`s-${i}-end`} error={e?.endTime?.message}>
                  <Input id={`s-${i}-end`} type="time" className="font-mono" invalid={!!e?.endTime} {...register(`sessions.${i}.endTime`)} />
                </Field>
                <Field label="Slot (min)" htmlFor={`s-${i}-slot`} error={e?.slotMinutes?.message}>
                  <Input id={`s-${i}-slot`} inputMode="numeric" className="font-mono" invalid={!!e?.slotMinutes} {...register(`sessions.${i}.slotMinutes`)} />
                </Field>
                <Field label="Room (optional)" htmlFor={`s-${i}-room`}>
                  <Input id={`s-${i}-room`} {...register(`sessions.${i}.room`)} />
                </Field>
                <Button variant="ghost" size="sm" className="self-end" onClick={() => remove(i)} aria-label={`Remove session ${i + 1}`}>
                  <Trash2 size={16} aria-hidden /> Remove
                </Button>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => append({ dayOfWeek: "1", startTime: "09:00", endTime: "13:00", slotMinutes: "15", room: "" })}>
              <Plus size={16} aria-hidden /> Add session
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={setSchedule.isPending}>
              {setSchedule.isPending ? "Saving…" : "Save schedule"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                reset(toForm());
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : staff.schedule.length === 0 ? (
        <p className="text-ink-muted">No schedule set.</p>
      ) : (
        <DetailList>
          {byDay
            .filter((d) => d.sessions.length > 0)
            .map((d) => (
              <DetailRow key={d.name} label={d.name}>
                <ul className="flex flex-col gap-1">
                  {d.sessions.map((s) => (
                    <li key={s.id}>
                      <span className="font-mono">
                        {s.startTime}–{s.endTime}
                      </span>
                      <span className="text-ink-muted">
                        {" "}
                        · {s.slotMinutes}-min slots{s.room && ` · ${s.room}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </DetailRow>
            ))}
        </DetailList>
      )}
    </Card>
  );
}
