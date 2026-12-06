"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { Tabs } from "@/shared/components/tabs";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useChangeComplaintStatus, useComplaints, useCreateComplaint, useFeedback } from "../hooks/use-crm";
import { complaintSchema, complaintToBody, resolutionSchema, type ComplaintFormInput, type ComplaintFormValues } from "../schemas/crm-schemas";
import {
  CATEGORY_LABELS,
  COMPLAINT_CATEGORIES,
  COMPLAINT_NEXT,
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_STATUS_TONES,
  COMPLAINT_STATUSES,
  SEVERITY_LABELS,
  SEVERITY_TONES,
  type ComplaintSeverity,
  type ComplaintStatus,
  type CrmComplaint,
  type CrmFeedback,
} from "../types";
import { AssigneeSelect } from "./assignee-select";

export function NewComplaintDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateComplaint();
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, setValue, formState: { errors } } = useForm<ComplaintFormInput, unknown, ComplaintFormValues>({
    resolver: zodResolver(complaintSchema),
    defaultValues: { complainantName: "", complainantPhone: "", category: "", severity: "", description: "", assignedTo: "" },
  });
  const submit = handleSubmit((v) =>
    create.mutate(complaintToBody(v, patient?.id ?? null), {
      onSuccess: () => (toast("Complaint logged"), onClose()),
      onError: (e) => setFormError(applyApiErrors(e, setError, ["complainantName", "complainantPhone", "category", "severity", "description"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Log complaint"
      description="Target to resolve: high 24 hours, medium 3 days, low 7 days."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="complaint-form" disabled={create.isPending}>
            Log complaint
          </Button>
        </>
      }
    >
      <form id="complaint-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="warning" title="Complaint not logged">{formError}</Alert>}
        {patient ? (
          <p className="flex items-center justify-between gap-3">
            <span>
              Patient: <span className="font-medium">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
            </span>
            <Button size="sm" variant="secondary" onClick={() => setPatient(null)}>
              Remove patient
            </Button>
          </p>
        ) : (
          <PatientPicker
            title="Patient (optional)"
            onPick={(p) => {
              setPatient(p);
              setValue("complainantName", p.fullName);
            }}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Complainant" htmlFor="cmp-name" required error={errors.complainantName?.message}>
            <Input id="cmp-name" invalid={!!errors.complainantName} {...register("complainantName")} />
          </Field>
          <Field label="Complainant phone" htmlFor="cmp-phone" error={errors.complainantPhone?.message}>
            <Input id="cmp-phone" inputMode="tel" className="font-mono" invalid={!!errors.complainantPhone} {...register("complainantPhone")} />
          </Field>
          <Field label="Category" htmlFor="cmp-category" required error={errors.category?.message}>
            <Select id="cmp-category" invalid={!!errors.category} {...register("category")}>
              <option value="">Choose</option>
              {COMPLAINT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Severity" htmlFor="cmp-severity" required error={errors.severity?.message}>
            <Select id="cmp-severity" invalid={!!errors.severity} {...register("severity")}>
              <option value="">Choose</option>
              {COMPLAINT_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assign to" htmlFor="cmp-assign">
            <AssigneeSelect id="cmp-assign" emptyLabel="Nobody yet" {...register("assignedTo")} />
          </Field>
        </div>
        <Field label="What happened" htmlFor="cmp-desc" required error={errors.description?.message}>
          <Textarea id="cmp-desc" rows={4} invalid={!!errors.description} {...register("description")} />
        </Field>
      </form>
    </Dialog>
  );
}

function ResolveDialog({ complaint, onClose }: { complaint: CrmComplaint; onClose: () => void }) {
  const change = useChangeComplaintStatus();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(resolutionSchema), defaultValues: { resolution: "" } });
  const submit = handleSubmit(({ resolution }) =>
    change.mutate(
      { id: complaint.id, body: { version: complaint.version, status: "RESOLVED", resolution } },
      { onSuccess: () => (toast("Complaint resolved"), onClose()), onError: (e) => setFormError(e.message) },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Resolve complaint: ${complaint.complainantName}`}
      description={complaint.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="resolve-form" disabled={change.isPending}>
            Resolve complaint
          </Button>
        </>
      }
    >
      <form id="resolve-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="warning" title="Not saved">{formError}</Alert>}
        <Field label="Resolution" htmlFor="cmp-resolution" required error={errors.resolution?.message}>
          <Textarea id="cmp-resolution" rows={3} invalid={!!errors.resolution} {...register("resolution")} />
        </Field>
      </form>
    </Dialog>
  );
}

const ACTION_LABELS: Record<"IN_PROGRESS" | "CLOSED", string> = { IN_PROGRESS: "Start work", CLOSED: "Close" };

function ComplaintsList() {
  const canManage = usePermission("crm.complaints.manage");
  const list = useListState({ filters: { status: "", severity: "" } });
  const complaints = useComplaints({ ...list.query, status: (list.filters.status || undefined) as ComplaintStatus | undefined, severity: (list.filters.severity || undefined) as ComplaintSeverity | undefined });
  const change = useChangeComplaintStatus();
  const [creating, setCreating] = useState(false);
  const [resolving, setResolving] = useState<CrmComplaint | null>(null);

  const move = (c: CrmComplaint, status: "IN_PROGRESS" | "CLOSED") =>
    change.mutate({ id: c.id, body: { version: c.version, status, resolution: null } }, { onSuccess: () => toast(`Complaint: ${COMPLAINT_STATUS_LABELS[status]}`), onError: (e) => toast(e.message) });

  const columns: Column<CrmComplaint>[] = [
    { key: "when", header: "Logged", sortKey: "createdAt", cell: (c) => <span className="font-mono text-label">{formatDateTime(c.createdAt)}</span> },
    { key: "who", header: "Complainant", cell: (c) => (
      <span className="flex flex-col">
        <span className="font-medium">{c.complainantName}</span>
        {c.patient && <span className="font-mono text-caption text-ink-muted">{c.patient.mrn}</span>}
      </span>
    ) },
    { key: "what", header: "Complaint", cell: (c) => (
      <span className="flex flex-col">
        <span>{CATEGORY_LABELS[c.category]}</span>
        <span className="text-caption text-ink-muted">{c.description}</span>
      </span>
    ) },
    { key: "severity", header: "Severity", sortKey: "severity", cell: (c) => <StatusPill tone={SEVERITY_TONES[c.severity]}>{SEVERITY_LABELS[c.severity]}</StatusPill> },
    { key: "assigned", header: "Assigned to", cell: (c) => c.assignedTo?.name ?? "Nobody" },
    { key: "status", header: "Status", cell: (c) => (
      <span className="flex flex-col items-start gap-0.5">
        <StatusPill tone={COMPLAINT_STATUS_TONES[c.status]}>{COMPLAINT_STATUS_LABELS[c.status]}</StatusPill>
        {c.overdue && <StatusPill tone="warning">Past target</StatusPill>}
        {c.tatHours !== null && <span className="font-mono text-caption text-ink-muted">TAT {c.tatHours} h</span>}
      </span>
    ) },
  ];

  return (
    <>
      <div className="mb-4 flex justify-end">
        {canManage && (
          <Button onClick={() => setCreating(true)}>
            <Plus size={18} aria-hidden /> Log complaint
          </Button>
        )}
      </div>
      <DataTable
        caption="Complaints"
        columns={columns}
        rows={complaints.data?.data}
        rowKey={(c) => c.id}
        loading={complaints.isPending}
        busy={complaints.isPlaceholderData}
        error={complaints.error?.message}
        emptyMessage="No complaint matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a complaint" placeholder="Complainant name" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="cmp-filter-status">
              <Select id="cmp-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">All</option>
                {COMPLAINT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {COMPLAINT_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Severity" htmlFor="cmp-filter-severity">
              <Select id="cmp-filter-severity" value={list.filters.severity} onChange={(e) => list.setFilter("severity", e.target.value)}>
                <option value="">All</option>
                {COMPLAINT_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        actions={(c) =>
          canManage && COMPLAINT_NEXT[c.status].length > 0 ? (
            <span className="flex flex-wrap gap-2">
              {COMPLAINT_NEXT[c.status].map((s) =>
                s === "RESOLVED" ? (
                  <Button key={s} size="sm" variant="secondary" onClick={() => setResolving(c)}>
                    Resolve
                  </Button>
                ) : (
                  <Button key={s} size="sm" variant="secondary" disabled={change.isPending} onClick={() => move(c, s)}>
                    {c.status === "RESOLVED" && s === "IN_PROGRESS" ? "Reopen" : ACTION_LABELS[s]}
                  </Button>
                ),
              )}
            </span>
          ) : null
        }
        pagination={complaints.data && { ...complaints.data.meta, onPageChange: list.setPage }}
      />
      {creating && <NewComplaintDialog onClose={() => setCreating(false)} />}
      {resolving && <ResolveDialog complaint={resolving} onClose={() => setResolving(null)} />}
    </>
  );
}

function FeedbackList() {
  const list = useListState();
  const feedback = useFeedback({ page: list.page, pageSize: 25 });
  const columns: Column<CrmFeedback>[] = [
    { key: "when", header: "Received", cell: (f) => <span className="font-mono text-label">{formatDateTime(f.submittedAt)}</span> },
    { key: "patient", header: "Patient", cell: (f) => (f.patient ? `${f.patient.fullName} (${f.patient.mrn})` : "Anonymous") },
    { key: "rating", header: "Rating", numeric: true, cell: (f) => (f.rating === null ? "None" : `${f.rating} of 5`) },
    { key: "comment", header: "Comment", cell: (f) => f.comment ?? "No comment" },
  ];
  return (
    <>
      {feedback.data && !feedback.data.available && (
        <div className="mb-4">
          <Alert tone="info" title="Portal feedback is not connected yet">
            Feedback patients leave on the patient portal will show here once the portal supplies it.
          </Alert>
        </div>
      )}
      <DataTable
        caption="Patient feedback"
        columns={columns}
        rows={feedback.data?.data}
        rowKey={(f) => f.id}
        loading={feedback.isPending}
        error={feedback.error?.message}
        emptyMessage="No feedback yet."
        pagination={feedback.data && { ...feedback.data.meta, onPageChange: list.setPage }}
      />
    </>
  );
}

export function ComplaintsPage() {
  const [tab, setTab] = useState<"complaints" | "feedback">("complaints");
  return (
    <>
      <PageHeader title="Complaints and feedback" description="Complaints logged by staff, and feedback patients leave on the portal." />
      <Tabs
        label="Complaints and feedback"
        active={tab}
        onChange={setTab}
        tabs={[
          { key: "complaints", label: "Complaints", content: <ComplaintsList /> },
          { key: "feedback", label: "Patient feedback", content: <FeedbackList /> },
        ]}
      />
    </>
  );
}
