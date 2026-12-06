"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAudits, useChecklists, useConductAudit, useCreateChecklist } from "../hooks/use-quality";
import { checklistSchema, checklistToBody, type ChecklistFormInput, type ChecklistFormValues } from "../schemas/quality-schemas";
import { RESULT_LABELS, type AuditResult, type QualityAudit, type QualityChecklist } from "../types";

function NewChecklistDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateChecklist();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ChecklistFormInput, unknown, ChecklistFormValues>({ resolver: zodResolver(checklistSchema), defaultValues: { name: "", description: "", items: "" } });
  const submit = handleSubmit((v) =>
    create.mutate(checklistToBody(v), {
      onSuccess: (c) => {
        toast(`Checklist ${c.name} added`);
        onClose();
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["name", "description", "items"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add checklist"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="checklist-form" disabled={create.isPending}>
            Add checklist
          </Button>
        </>
      }
    >
      <form id="checklist-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not added">
            {formError}
          </Alert>
        )}
        <Field label="Name" htmlFor="cl-name" required error={errors.name?.message} hint="e.g. Hand hygiene audit">
          <Input id="cl-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Description (optional)" htmlFor="cl-desc">
          <Input id="cl-desc" {...register("description")} />
        </Field>
        <Field label="Items" htmlFor="cl-items" required error={errors.items?.message} hint="One item per line">
          <Textarea id="cl-items" rows={8} invalid={!!errors.items} {...register("items")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Conduct an audit: pick a checklist, department and date, then answer each item.
function ConductAuditDialog({ checklists, onClose }: { checklists: QualityChecklist[]; onClose: () => void }) {
  const { hospital } = useSessionInfo();
  const departments = useActiveDepartments();
  const conduct = useConductAudit();
  const [checklistId, setChecklistId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [auditDate, setAuditDate] = useState(() => todayIn(hospital.timezone));
  const [answers, setAnswers] = useState<Record<string, AuditResult>>({});
  const [note, setNote] = useState("");
  const checklist = checklists.find((c) => c.id === checklistId);
  const complete = !!checklist && checklist.items.every((it) => answers[it.id]);
  const yes = checklist ? checklist.items.filter((it) => answers[it.id] === "YES").length : 0;
  const applicable = checklist ? checklist.items.filter((it) => answers[it.id] && answers[it.id] !== "NOT_APPLICABLE").length : 0;

  const submit = () => {
    if (!checklist || !departmentId || !complete) return;
    conduct.mutate(
      { checklistId, departmentId, auditDate, responses: checklist.items.map((it) => ({ itemId: it.id, result: answers[it.id]!, note: null })), note: note.trim() || null },
      {
        onSuccess: (a) => {
          toast(`Audit saved: ${a.compliancePct === null ? "no applicable items" : `${a.compliancePct}% compliant`}`);
          onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Conduct audit"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!complete || !departmentId || conduct.isPending}>
            Save audit
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {conduct.error && (
          <Alert tone="warning" title="Not saved">
            {conduct.error.message}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Checklist" htmlFor="au-checklist" required>
            <Select
              id="au-checklist"
              value={checklistId}
              onChange={(e) => {
                setChecklistId(e.target.value);
                setAnswers({});
              }}
            >
              <option value="">Choose</option>
              {checklists.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Department" htmlFor="au-dept" required>
            <Select id="au-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Choose</option>
              {(departments.data?.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date" htmlFor="au-date" required>
            <DatePicker id="au-date" value={auditDate} onChange={(e) => setAuditDate(e.target.value)} />
          </Field>
        </div>
        {checklist && (
          <fieldset className="flex flex-col divide-y divide-border rounded-md border border-border">
            <legend className="sr-only">Items</legend>
            {checklist.items.map((it) => (
              <div key={it.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                <span id={`au-item-${it.id}`}>{it.text}</span>
                <Select
                  aria-labelledby={`au-item-${it.id}`}
                  className="w-44"
                  value={answers[it.id] ?? ""}
                  onChange={(e) => setAnswers((a) => ({ ...a, [it.id]: e.target.value as AuditResult }))}
                >
                  <option value="">Answer</option>
                  {(Object.keys(RESULT_LABELS) as AuditResult[]).map((r) => (
                    <option key={r} value={r}>
                      {RESULT_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </fieldset>
        )}
        {checklist && (
          <p className="text-label text-ink-muted">
            {applicable === 0 ? "Compliance shows once items are answered." : `Compliance so far: ${Math.round((yes / applicable) * 10000) / 100}% (${yes} of ${applicable})`}
          </p>
        )}
        <Field label="Note (optional)" htmlFor="au-note">
          <Input id="au-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

const complianceTone = (pct: number | null) => (pct === null ? "neutral" : pct >= 90 ? "success" : pct >= 75 ? "warning" : "critical");

export function AuditsPage() {
  const canManage = usePermission("quality.manage");
  const list = useListState({ filters: { checklistId: "" } });
  const audits = useAudits({ ...list.query, checklistId: list.filters.checklistId || undefined });
  const checklists = useChecklists({ page: 1, pageSize: 100 });
  const active = (checklists.data?.data ?? []).filter((c) => c.isActive);
  const [dialog, setDialog] = useState<"checklist" | "audit" | null>(null);

  const columns: Column<QualityAudit>[] = [
    { key: "date", header: "Date", sortKey: "auditDate", cell: (a) => <span className="font-mono text-label">{formatDay(a.auditDate)}</span> },
    { key: "checklist", header: "Checklist", cell: (a) => a.checklistName },
    { key: "dept", header: "Department", cell: (a) => a.department.name ?? "—" },
    { key: "by", header: "Audited by", cell: (a) => a.auditedByName ?? "—" },
    { key: "count", header: "Yes", numeric: true, cell: (a) => `${a.compliantCount} of ${a.applicableCount}` },
    {
      key: "pct",
      header: "Compliance",
      sortKey: "compliancePct",
      cell: (a) => <StatusPill tone={complianceTone(a.compliancePct)}>{a.compliancePct === null ? "Not applicable" : `${a.compliancePct}%`}</StatusPill>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Audits"
        description="Checklist audits by department, with compliance (yes out of applicable items)."
        actions={
          canManage && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setDialog("checklist")}>
                <Plus size={18} aria-hidden /> Add checklist
              </Button>
              <Button onClick={() => setDialog("audit")} disabled={active.length === 0}>
                Conduct audit
              </Button>
            </div>
          )
        }
      />
      <DataTable
        caption="Audits"
        columns={columns}
        rows={audits.data?.data}
        rowKey={(a) => a.id}
        loading={audits.isPending}
        busy={audits.isPlaceholderData}
        error={audits.error?.message}
        emptyMessage="No audits yet."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <Field label="Checklist" htmlFor="au-filter">
            <Select id="au-filter" value={list.filters.checklistId} onChange={(e) => list.setFilter("checklistId", e.target.value)}>
              <option value="">All checklists</option>
              {(checklists.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        }
        pagination={audits.data && { ...audits.data.meta, onPageChange: list.setPage }}
      />
      {dialog === "checklist" && <NewChecklistDialog onClose={() => setDialog(null)} />}
      {dialog === "audit" && <ConductAuditDialog checklists={active} onClose={() => setDialog(null)} />}
    </>
  );
}
