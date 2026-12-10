"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DatePicker } from "@/shared/components/date-picker";
import { Field, Input } from "@/shared/components/field";
import { ApiError } from "@/shared/lib/api-client";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddLeave, useCancelLeave } from "../hooks/use-staff";
import type { StaffProfile } from "../types";

export function StaffLeaveCard({ staff, canEdit }: { staff: StaffProfile; canEdit: boolean }) {
  const { hospital } = useSessionInfo();
  const addLeave = useAddLeave(staff.id);
  const cancelLeave = useCancelLeave(staff.id);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ startDate: "", endDate: "", reason: "" });
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    if (!form.startDate || !form.endDate) return setProblem("Enter the first and last day of leave.");
    if (form.endDate < form.startDate) return setProblem("The last day cannot be before the first day.");
    setProblem(null);
    addLeave.mutate(
      { startDate: form.startDate, endDate: form.endDate, reason: form.reason.trim() || null },
      {
        onSuccess: () => {
          setAdding(false);
          setForm({ startDate: "", endDate: "", reason: "" });
          toast("Leave added");
        },
        onError: (e) => setProblem(e instanceof ApiError ? e.message : "Not saved."),
      },
    );
  };

  return (
    <Card
      title="Leave"
      description="No appointments can be booked on these days."
      action={
        canEdit &&
        !adding && (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden /> Add leave
          </Button>
        )
      }
    >
      {adding && (
        <div className="flex flex-col gap-3 rounded-sm border border-border p-3">
          {problem && <Alert tone="critical" title="Not saved">{problem}</Alert>}
          <div className="flex flex-wrap gap-3">
            <Field label="First day" htmlFor="leave-start">
              <DatePicker id="leave-start" min={todayIn(hospital.timezone)} className="w-44" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="Last day" htmlFor="leave-end">
              <DatePicker id="leave-end" min={form.startDate || todayIn(hospital.timezone)} className="w-44" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
            <Field label="Reason (optional)" htmlFor="leave-reason" className="min-w-60 flex-1">
              <Input id="leave-reason" maxLength={200} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={addLeave.isPending}>
              {addLeave.isPending ? "Saving…" : "Save leave"}
            </Button>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {staff.upcomingLeave.length === 0 ? (
        <p className="text-ink-muted">No upcoming leave.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {staff.upcomingLeave.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-mono">
                  {formatDay(l.startDate)}
                  {l.endDate !== l.startDate && ` – ${formatDay(l.endDate)}`}
                </span>
                {l.reason && <span className="text-ink-muted"> · {l.reason}</span>}
              </span>
              {canEdit && (
                <Button variant="ghost" size="sm" disabled={cancelLeave.isPending} onClick={() => cancelLeave.mutate(l.id)}>
                  Cancel leave
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
