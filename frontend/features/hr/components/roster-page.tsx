"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCreateShift, useRoster, useSaveRoster, useShifts } from "../hooks/use-hr";
import { shiftSchema, shiftToBody, type ShiftFormValues } from "../schemas/hr-schemas";
import { StaffPicker } from "./staff-picker";

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Monday of the week the day is in.
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

function AddShiftDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateShift();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ShiftFormValues>({ resolver: zodResolver(shiftSchema), defaultValues: { name: "", startTime: "", endTime: "" } });
  const submit = handleSubmit((values) =>
    create.mutate(shiftToBody(values), {
      onSuccess: (s) => {
        toast(`Shift ${s.name} added`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["name", "startTime", "endTime"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add shift"
      description="An end time at or before the start time means the shift ends the next morning."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="shift-form" disabled={create.isPending}>
            Add shift
          </Button>
        </>
      }
    >
      <form id="shift-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Shift not added">
            {formError}
          </Alert>
        )}
        <Field label="Name" htmlFor="shift-name" required error={errors.name?.message}>
          <Input id="shift-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts" htmlFor="shift-start" required error={errors.startTime?.message}>
            <Input id="shift-start" type="time" className="font-mono" invalid={!!errors.startTime} {...register("startTime")} />
          </Field>
          <Field label="Ends" htmlFor="shift-end" required error={errors.endTime?.message}>
            <Input id="shift-end" type="time" className="font-mono" invalid={!!errors.endTime} {...register("endTime")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

// key: staffId|dutyDate -> shiftId ("" = off)
type Grid = Record<string, string>;

export function RosterPage() {
  const session = useSessionInfo();
  const canManage = usePermission("hr.roster.manage");
  const departments = useActiveDepartments();
  const shifts = useShifts();
  const [departmentId, setDepartmentId] = useState("");
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayIn(session.hospital.timezone)));
  const roster = useRoster(departmentId, weekStart);
  const save = useSaveRoster();
  const [addingShift, setAddingShift] = useState(false);
  // Edits since the saved week loaded; reset whenever another week or department loads.
  const loadedKey = roster.data ? `${roster.data.departmentId}|${roster.data.weekStart}|${roster.dataUpdatedAt}` : "";
  const [edits, setEdits] = useState<{ key: string; grid: Grid; people: { id: string; name: string }[] }>({ key: "", grid: {}, people: [] });
  const saved = useMemo(() => {
    const grid: Grid = {};
    const seen = new Map<string, string>();
    for (const e of roster.data?.entries ?? []) {
      grid[`${e.staffId}|${e.dutyDate}`] = e.shiftId;
      seen.set(e.staffId, e.staffName ?? "Staff member");
    }
    return { grid, people: [...seen].map(([id, name]) => ({ id, name })) };
  }, [roster.data]);
  const current = edits.key === loadedKey ? edits : { key: loadedKey, ...saved };
  const { grid, people } = current;
  const setGrid = (update: (g: Grid) => Grid) => setEdits({ ...current, grid: update(current.grid) });
  const setPeople = (update: (p: { id: string; name: string }[]) => { id: string; name: string }[]) => setEdits({ ...current, people: update(current.people) });
  const [saveError, setSaveError] = useState<string | null>(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const activeShifts = (shifts.data?.data ?? []).filter((s) => s.isActive);

  const onSave = () => {
    setSaveError(null);
    const entries = Object.entries(grid)
      .filter(([, shiftId]) => shiftId !== "")
      .map(([key, shiftId]) => {
        const [staffId, dutyDate] = key.split("|") as [string, string];
        return { staffId, shiftId, dutyDate };
      })
      .filter((e) => people.some((p) => p.id === e.staffId));
    save.mutate(
      { departmentId, weekStart, entries },
      {
        onSuccess: (r) => toast(r.warnings.length > 0 ? `Roster saved with ${r.warnings.length} overlap warnings` : "Roster saved"),
        onError: (error) => setSaveError(error.message),
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Duty roster"
        description="Plan the week for one department. Overlapping shifts are allowed but shown as warnings."
        actions={
          canManage && (
            <Button variant="secondary" onClick={() => setAddingShift(true)}>
              <Plus size={18} aria-hidden /> Add shift
            </Button>
          )
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Department" htmlFor="roster-dept">
          <Select id="roster-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">Choose</option>
            {(departments.data?.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Week starting" htmlFor="roster-week">
          <DatePicker id="roster-week" className="font-mono" value={weekStart} onChange={(e) => e.target.value && setWeekStart(mondayOf(e.target.value))} />
        </Field>
        <span className="pb-2 text-label text-ink-muted">
          Shifts: {activeShifts.map((s) => `${s.name} ${s.startTime}-${s.endTime}`).join(", ") || "none yet"}
        </span>
      </div>
      {!departmentId ? (
        <Alert tone="info" title="Choose a department">
          The roster is planned one department and one week at a time.
        </Alert>
      ) : roster.isPending ? (
        <ContentSkeleton />
      ) : (
        <Card title={`Week of ${formatDay(weekStart)}`} action={canManage && <Button onClick={onSave} disabled={save.isPending}>Save roster</Button>}>
          {saveError && (
            <Alert tone="warning" title="Roster not saved">
              {saveError}
            </Alert>
          )}
          {roster.data && roster.data.warnings.length > 0 && (
            <Alert tone="warning" title="Overlapping shifts">
              <ul className="list-disc pl-5">
                {roster.data.warnings.map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            </Alert>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-label">
              <caption className="sr-only">Duty roster</caption>
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="p-2">Staff</th>
                  {days.map((d) => (
                    <th key={d} className="p-2 font-mono">
                      {formatDay(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id} className="border-b border-border">
                    <td className="p-2 font-medium">{p.name}</td>
                    {days.map((d) => (
                      <td key={d} className="p-1">
                        <Select
                          aria-label={`${p.name} on ${d}`}
                          value={grid[`${p.id}|${d}`] ?? ""}
                          disabled={!canManage}
                          onChange={(e) => setGrid((g) => ({ ...g, [`${p.id}|${d}`]: e.target.value }))}
                        >
                          <option value="">Off</option>
                          {activeShifts.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {people.length === 0 && <StatusPill tone="neutral">No one rostered this week</StatusPill>}
          {canManage && (
            <Field label="Add staff to this roster" htmlFor="roster-add">
              <StaffPicker
                id="roster-add"
                value=""
                onChange={(id, name) => id && !people.some((p) => p.id === id) && setPeople((list) => [...list, { id, name }])}
              />
            </Field>
          )}
        </Card>
      )}
      {addingShift && <AddShiftDialog onClose={() => setAddingShift(false)} />}
    </>
  );
}
