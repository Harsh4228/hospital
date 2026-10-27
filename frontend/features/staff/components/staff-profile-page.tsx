"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useUpdateUser } from "@/features/auth";
import { useState, type ReactNode } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDay, formatMoney, formatPhone, minorToInput, parseMoneyToMinor, todayIn } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useAddLeave, useCancelLeave, useSetFees, useSetSchedule, useStaffMember, useUpdateStaff } from "../hooks/use-staff";
import { scheduleSchema, type ScheduleForm } from "../schemas/staff-schemas";
import { DAY_NAMES, STAFF_TYPE_LABELS, VISIT_TYPE_LABELS, VISIT_TYPES, type StaffProfile, type VisitType } from "../types";
import { CreateLoginDialog } from "./create-login-dialog";
import { StaffFormDialog } from "./staff-form-dialog";

function Card({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-section-title">{title}</h2>
          {description && <p className="text-label text-ink-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[160px_1fr] gap-2 border-b border-border py-2 last:border-b-0">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd>{children || <span className="text-ink-muted">—</span>}</dd>
    </div>
  );
}

// ---- Consultation fees --------------------------------------------------------

function FeesCard({ staff, canEdit }: { staff: StaffProfile; canEdit: boolean }) {
  const { hospital } = useSessionInfo();
  const setFees = useSetFees(staff.id);
  const [editing, setEditing] = useState(false);
  const current = (t: VisitType) => staff.fees.find((f) => f.visitType === t)?.feeMinor;
  const [values, setValues] = useState<Record<VisitType, string>>({ NEW: "", FOLLOW_UP: "" });
  const [problem, setProblem] = useState<string | null>(null);

  const start = () => {
    setValues({ NEW: current("NEW") !== undefined ? minorToInput(current("NEW")!) : "", FOLLOW_UP: current("FOLLOW_UP") !== undefined ? minorToInput(current("FOLLOW_UP")!) : "" });
    setProblem(null);
    setEditing(true);
  };

  const save = () => {
    const fees: { visitType: VisitType; feeMinor: number }[] = [];
    for (const t of VISIT_TYPES) {
      if (!values[t].trim()) continue;
      const minor = parseMoneyToMinor(values[t]);
      if (minor === null) return setProblem(`${VISIT_TYPE_LABELS[t]}: enter an amount like 500 or 500.50`);
      fees.push({ visitType: t, feeMinor: minor });
    }
    setFees.mutate({ fees, version: staff.version }, { onSuccess: () => setEditing(false), onError: (e) => setProblem(e instanceof ApiError ? e.message : "Not saved.") });
  };

  return (
    <Card
      title="Consultation fees"
      description="Charged on OPD bills. A new fee applies to new bills only."
      action={
        canEdit &&
        !editing && (
          <Button variant="ghost" size="sm" onClick={start}>
            <Pencil size={16} aria-hidden /> Edit fees
          </Button>
        )
      }
    >
      {editing ? (
        <div className="flex flex-col gap-4">
          {problem && <Alert tone="critical" title="Not saved">{problem}</Alert>}
          <div className="flex flex-wrap gap-4">
            {VISIT_TYPES.map((t) => (
              <Field key={t} label={`${VISIT_TYPE_LABELS[t]} (₹)`} htmlFor={`fee-${t}`} hint="Leave empty for no fee">
                <Input id={`fee-${t}`} inputMode="decimal" className="max-w-36 font-mono" value={values[t]} onChange={(e) => setValues({ ...values, [t]: e.target.value })} />
              </Field>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={setFees.isPending}>
              {setFees.isPending ? "Saving…" : "Save fees"}
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <dl>
          {VISIT_TYPES.map((t) => (
            <Row key={t} label={VISIT_TYPE_LABELS[t]}>
              {current(t) !== undefined && <span className="font-mono">{formatMoney(current(t)!, hospital.currency)}</span>}
            </Row>
          ))}
        </dl>
      )}
    </Card>
  );
}

// ---- Weekly schedule ----------------------------------------------------------

function ScheduleCard({ staff, canEdit }: { staff: StaffProfile; canEdit: boolean }) {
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
      { onSuccess: () => setEditing(false), onError: (e) => setFormError(applyApiErrors(e, setError, [])) },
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
        <dl>
          {byDay
            .filter((d) => d.sessions.length > 0)
            .map((d) => (
              <Row key={d.name} label={d.name}>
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
              </Row>
            ))}
        </dl>
      )}
    </Card>
  );
}

// ---- Leave --------------------------------------------------------------------

function LeaveCard({ staff, canEdit }: { staff: StaffProfile; canEdit: boolean }) {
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
              <Input id="leave-start" type="date" min={todayIn(hospital.timezone)} className="w-44" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="Last day" htmlFor="leave-end">
              <Input id="leave-end" type="date" min={form.startDate || todayIn(hospital.timezone)} className="w-44" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
            <Field label="Reason (optional)" htmlFor="leave-reason" className="min-w-60 flex-1">
              <Input id="leave-reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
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

// ---- Page ---------------------------------------------------------------------

// Marking staff inactive can also deactivate their login, so they cannot keep using Hospital.
function StatusDialog({ staff, open, onClose }: { staff: StaffProfile; open: boolean; onClose: () => void }) {
  const update = useUpdateStaff(staff.id);
  const updateUser = useUpdateUser();
  const canDeactivateLogin = usePermission("users.deactivate");
  const loginActive = !!staff.user?.isActive;
  const [alsoLogin, setAlsoLogin] = useState(true);
  const deactivating = staff.isActive;
  const error = [update.error, updateUser.error].find((e) => e instanceof ApiError) as ApiError | undefined;

  const confirm = () => {
    update.mutate(
      { isActive: !staff.isActive, version: staff.version },
      {
        onSuccess: () => {
          if (deactivating && loginActive && alsoLogin && canDeactivateLogin && staff.user) {
            updateUser.mutate({ id: staff.user.id, values: { isActive: false }, version: staff.user.version }, { onSuccess: onClose });
          } else onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={deactivating ? `Mark ${staff.fullName} inactive?` : `Mark ${staff.fullName} active?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={deactivating ? "danger" : "primary"} disabled={update.isPending || updateUser.isPending} onClick={confirm}>
            {deactivating ? "Mark inactive" : "Mark active"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="critical" title="Not changed">{error.message}</Alert>}
        <p>
          {deactivating
            ? "They no longer appear in staff lists for new work. Their records are kept."
            : "They appear in staff lists again. Their login, if any, is not reactivated automatically."}
        </p>
        {deactivating && loginActive && canDeactivateLogin && (
          <Checkbox
            id="also-login"
            checked={alsoLogin}
            onChange={(e) => setAlsoLogin(e.target.checked)}
            label={`Also deactivate their login (${staff.user!.email})`}
            description="They are logged out at once. Recommended when someone leaves."
          />
        )}
      </div>
    </Dialog>
  );
}

export function StaffProfilePage({ staffId }: { staffId: string }) {
  const staff = useStaffMember(staffId);
  const canManage = usePermission("staff.manage");
  const canSchedule = usePermission("staff.schedules.manage");
  const canCreateLogin = usePermission("users.create");
  const canSeeUsers = usePermission("users.read");
  const [editing, setEditing] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [creatingLogin, setCreatingLogin] = useState(false);

  if (staff.isPending) return <p className="text-ink-muted">Loading…</p>;
  if (staff.isError) {
    const missing = staff.error instanceof ApiError && staff.error.status === 404;
    return <Alert tone={missing ? "warning" : "critical"} title={missing ? "Staff member not found" : "Could not load"}>{staff.error.message}</Alert>;
  }
  const s = staff.data;
  const isDoctor = s.staffType === "DOCTOR";

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-page-title">{s.fullName}</h1>
        <span className="text-ink-muted">
          {STAFF_TYPE_LABELS[s.staffType]}
          {s.specialty && ` · ${s.specialty}`}
          {s.department?.name && ` · ${s.department.name}`}
        </span>
        {!s.isActive && <StatusPill tone="neutral">Inactive</StatusPill>}
        {canManage && (
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden /> Edit profile
            </Button>
            <Button variant="ghost" onClick={() => setChangingStatus(true)}>
              {s.isActive ? "Mark inactive" : "Mark active"}
            </Button>
          </div>
        )}
      </div>
      {s.isActive && s.user && !s.user.isActive && (
        <Alert tone="warning" title="Their login is deactivated">
          {s.fullName} is active staff but cannot log in. Reactivate the login from their account page if they still need Hospital.
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Profile">
          <dl>
            <Row label="Employee number">{s.staffCode && <span className="font-mono">{s.staffCode}</span>}</Row>
            <Row label="Designation">{s.designation}</Row>
            <Row label="Qualifications">{s.qualifications}</Row>
            <Row label="Council reg. no.">{s.registrationNumber && <span className="font-mono">{s.registrationNumber}</span>}</Row>
            <Row label="ABDM HPR ID">{s.hprId && <span className="font-mono">{s.hprId.replace(/^(\d{2})(\d{4})(\d{4})(\d{4})$/, "$1-$2-$3-$4")}</span>}</Row>
            <Row label="Phone">{s.phone && <span className="font-mono">{formatPhone(s.phone)}</span>}</Row>
            <Row label="Email">{s.email}</Row>
            <Row label="Joined on">{s.joinedOn && formatDay(s.joinedOn)}</Row>
            <Row label="Login account">
              {s.user ? (
                <span className="flex flex-wrap items-center gap-2">
                  {canSeeUsers ? (
                    <Link href={`/settings/users/${s.user.id}`} className="text-primary hover:underline">
                      {s.user.email}
                    </Link>
                  ) : (
                    s.user.email
                  )}
                  <span className="text-ink-muted">({s.user.roles.join(", ")})</span>
                  {!s.user.isActive && <StatusPill tone="neutral">Deactivated</StatusPill>}
                </span>
              ) : canManage && canCreateLogin && s.isActive ? (
                <Button variant="secondary" size="sm" onClick={() => setCreatingLogin(true)}>
                  <KeyRound size={16} aria-hidden /> Create login
                </Button>
              ) : (
                <span className="text-ink-muted">No login</span>
              )}
            </Row>
          </dl>
        </Card>
        {isDoctor ? (
          <FeesCard staff={s} canEdit={canManage} />
        ) : (
          <Card title="Consultation fees and schedule">
            <p className="text-ink-muted">Fees and the OPD schedule are for doctors. Duty rosters for other staff come later.</p>
          </Card>
        )}
        {isDoctor && <ScheduleCard staff={s} canEdit={canSchedule} />}
        <LeaveCard staff={s} canEdit={canSchedule} />
      </div>

      {canManage && <StaffFormDialog staff={s} open={editing} onClose={() => setEditing(false)} />}
      {canManage && <StatusDialog staff={s} open={changingStatus} onClose={() => setChangingStatus(false)} />}
      {/* Stays mounted after the login exists, to show the generated password once. */}
      {canManage && canCreateLogin && (creatingLogin || !s.user) && (
        <CreateLoginDialog staff={s} open={creatingLogin} onClose={() => setCreatingLogin(false)} />
      )}
    </>
  );
}
