"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useApplyLeave, useCreateLeaveType, useDecideLeave, useLeaveList, useLeaveTypes, useOwnBalance, useOwnLeave } from "../hooks/use-hr";
import {
  applyLeaveSchema,
  applyLeaveToBody,
  leaveTypeSchema,
  leaveTypeToBody,
  type ApplyLeaveFormInput,
  type ApplyLeaveFormValues,
  type LeaveTypeFormInput,
  type LeaveTypeFormValues,
} from "../schemas/hr-schemas";
import { LEAVE_STATUS_LABELS, LEAVE_STATUS_TONES, type HrLeaveApplication, type LeaveStatus } from "../types";

const period = (l: HrLeaveApplication) => (l.fromDate === l.toDate ? `${formatDay(l.fromDate)}${l.halfDay ? " (half day)" : ""}` : `${formatDay(l.fromDate)} to ${formatDay(l.toDate)}`);

export function ApplyLeaveDialog({ onClose }: { onClose: () => void }) {
  const types = useLeaveTypes();
  const apply = useApplyLeave();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ApplyLeaveFormInput, unknown, ApplyLeaveFormValues>({
    resolver: zodResolver(applyLeaveSchema),
    defaultValues: { leaveTypeId: "", fromDate: "", toDate: "", halfDay: false, reason: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    apply.mutate(applyLeaveToBody(values), {
      onSuccess: (l) => {
        toast(`Leave applied for: ${l.days} days`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["leaveTypeId", "fromDate", "toDate", "halfDay", "reason"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Apply for leave"
      description="Your application waits for approval by HR or your head of department."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="leave-form" disabled={apply.isPending}>
            Apply for leave
          </Button>
        </>
      }
    >
      <form id="leave-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Leave not applied for">
            {formError}
          </Alert>
        )}
        <Field label="Leave type" htmlFor="leave-type" required error={errors.leaveTypeId?.message}>
          <Select id="leave-type" invalid={!!errors.leaveTypeId} {...register("leaveTypeId")}>
            <option value="">Choose</option>
            {(types.data ?? [])
              .filter((t) => t.isActive)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.isPaid ? "" : " (unpaid)"}
                </option>
              ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From" htmlFor="leave-from" required error={errors.fromDate?.message}>
            <DatePicker id="leave-from" className="font-mono" invalid={!!errors.fromDate} {...register("fromDate")} />
          </Field>
          <Field label="To" htmlFor="leave-to" required error={errors.toDate?.message}>
            <DatePicker id="leave-to" className="font-mono" invalid={!!errors.toDate} {...register("toDate")} />
          </Field>
        </div>
        <Checkbox id="leave-half" label="Half day" {...register("halfDay")} />
        {errors.halfDay?.message && <p className="text-caption text-critical">{errors.halfDay.message}</p>}
        <Field label="Reason (optional)" htmlFor="leave-reason">
          <Input id="leave-reason" {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

function AddLeaveTypeDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateLeaveType();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LeaveTypeFormInput, unknown, LeaveTypeFormValues>({ resolver: zodResolver(leaveTypeSchema), defaultValues: { code: "", name: "", yearlyQuota: "", isPaid: true } });
  const submit = handleSubmit((values) =>
    create.mutate(leaveTypeToBody(values), {
      onSuccess: (t) => {
        toast(`Leave type ${t.name} added`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "yearlyQuota"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add leave type"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="leave-type-form" disabled={create.isPending}>
            Add leave type
          </Button>
        </>
      }
    >
      <form id="leave-type-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Leave type not added">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Code" htmlFor="lt-code" required error={errors.code?.message}>
            <Input id="lt-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
          </Field>
          <Field label="Name" htmlFor="lt-name" required error={errors.name?.message} className="sm:col-span-2">
            <Input id="lt-name" invalid={!!errors.name} {...register("name")} />
          </Field>
        </div>
        <Field label="Days a year" htmlFor="lt-quota" required error={errors.yearlyQuota?.message}>
          <Input id="lt-quota" inputMode="numeric" className="font-mono" invalid={!!errors.yearlyQuota} {...register("yearlyQuota")} />
        </Field>
        <Checkbox id="lt-paid" label="Paid leave" description="Unpaid leave reduces the month's salary." {...register("isPaid")} />
      </form>
    </Dialog>
  );
}

export function LeavePage() {
  const canApprove = usePermission("hr.leave.approve");
  const list = useListState({ filters: { status: "PENDING" } });
  const leave = useLeaveList({ page: list.page, pageSize: 25, sort: list.query.sort, status: (list.filters.status || undefined) as LeaveStatus | undefined });
  const types = useLeaveTypes();
  const decide = useDecideLeave();
  const [addingType, setAddingType] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = (l: HrLeaveApplication, decision: "approve" | "reject" | "cancel") => {
    setError(null);
    decide.mutate({ id: l.id, decision, version: l.version }, { onSuccess: () => toast(`Leave ${decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "cancelled"}`), onError: (e) => setError(e.message) });
  };
  const columns: Column<HrLeaveApplication>[] = [
    { key: "staff", header: "Staff", cell: (l) => <span className="font-medium">{l.staff.name ?? "—"}</span> },
    { key: "type", header: "Type", cell: (l) => l.leaveType.name },
    { key: "when", header: "When", sortKey: "fromDate", cell: (l) => <span className="font-mono">{period(l)}</span> },
    { key: "days", header: "Days", numeric: true, cell: (l) => l.days },
    { key: "reason", header: "Reason", cell: (l) => l.reason ?? "—" },
    { key: "status", header: "Status", cell: (l) => <StatusPill tone={LEAVE_STATUS_TONES[l.status]}>{LEAVE_STATUS_LABELS[l.status]}</StatusPill> },
  ];
  return (
    <>
      <PageHeader
        title="Leave"
        description="Applications to approve. Nobody can approve their own leave."
        actions={
          canApprove && (
            <Button variant="secondary" onClick={() => setAddingType(true)}>
              <Plus size={18} aria-hidden /> Add leave type
            </Button>
          )
        }
      />
      {error && (
        <Alert tone="warning" title="Not changed">
          {error}
        </Alert>
      )}
      <DataTable
        caption="Leave applications"
        columns={columns}
        rows={leave.data?.data}
        rowKey={(l) => l.id}
        loading={leave.isPending}
        busy={leave.isPlaceholderData}
        error={leave.error?.message}
        emptyMessage="No leave applications."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <Field label="Status" htmlFor="leave-filter">
            <Select id="leave-filter" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">All</option>
              {Object.entries(LEAVE_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        }
        actions={(l) =>
          canApprove && (l.status === "PENDING" || l.status === "APPROVED") ? (
            <div className="flex gap-2">
              {l.status === "PENDING" && (
                <>
                  <Button size="sm" onClick={() => act(l, "approve")} disabled={decide.isPending}>
                    Approve
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => act(l, "reject")} disabled={decide.isPending}>
                    Reject
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={() => act(l, "cancel")} disabled={decide.isPending}>
                Cancel leave
              </Button>
            </div>
          ) : null
        }
        pagination={leave.data && { ...leave.data.meta, onPageChange: list.setPage }}
      />
      <Card title="Leave types">
        <ul className="flex flex-col gap-1 text-label">
          {(types.data ?? []).map((t) => (
            <li key={t.id}>
              <span className="font-mono">{t.code}</span> {t.name}: {t.yearlyQuota} days a year{t.isPaid ? "" : ", unpaid"}
              {t.isActive ? "" : " (inactive)"}
            </li>
          ))}
        </ul>
      </Card>
      {addingType && <AddLeaveTypeDialog onClose={() => setAddingType(false)} />}
    </>
  );
}

// The logged-in staff member's balance and applications.
export function MyLeaveCard() {
  const { hospital } = useSessionInfo();
  const year = Number(todayIn(hospital.timezone).slice(0, 4));
  const balance = useOwnBalance(year);
  const [page, setPage] = useState(1);
  const mine = useOwnLeave({ page, pageSize: 10 });
  const decide = useDecideLeave();
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const columns: Column<HrLeaveApplication>[] = [
    { key: "type", header: "Type", cell: (l) => l.leaveType.name },
    { key: "when", header: "When", cell: (l) => <span className="font-mono">{period(l)}</span> },
    { key: "days", header: "Days", numeric: true, cell: (l) => l.days },
    { key: "status", header: "Status", cell: (l) => <StatusPill tone={LEAVE_STATUS_TONES[l.status]}>{LEAVE_STATUS_LABELS[l.status]}</StatusPill> },
  ];
  return (
    <Card
      title={`My leave ${year}`}
      action={
        <Button onClick={() => setApplying(true)}>
          <Plus size={18} aria-hidden /> Apply for leave
        </Button>
      }
    >
      {error && (
        <Alert tone="warning" title="Not cancelled">
          {error}
        </Alert>
      )}
      <ul className="flex flex-col gap-1 text-label">
        {(balance.data?.balances ?? []).map((b) => (
          <li key={b.leaveType.id}>
            {b.leaveType.name}: used {b.used}, pending {b.pending}
            {b.remaining !== null ? `, ${b.remaining} of ${b.quota} left` : " (unpaid)"}
          </li>
        ))}
      </ul>
      <DataTable
        caption="My leave applications"
        columns={columns}
        rows={mine.data?.data}
        rowKey={(l) => l.id}
        loading={mine.isPending}
        error={mine.error?.message}
        emptyMessage="You have not applied for leave."
        actions={(l) =>
          l.status === "PENDING" || l.status === "APPROVED" ? (
            <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate({ id: l.id, decision: "cancel", version: l.version }, { onSuccess: () => toast("Leave cancelled"), onError: (e) => setError(e.message) })}>
              Cancel leave
            </Button>
          ) : null
        }
        pagination={mine.data && { ...mine.data.meta, onPageChange: setPage }}
      />
      {applying && <ApplyLeaveDialog onClose={() => setApplying(false)} />}
    </Card>
  );
}
