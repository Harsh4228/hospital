"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useDepartments, useSaveDepartment } from "../hooks/use-settings";
import { departmentSchema, type DepartmentFormInput, type DepartmentValues } from "../schemas/settings-schemas";
import { DEPARTMENT_KIND_LABELS, DEPARTMENT_KINDS, type Department, type DepartmentKind } from "../types";

function DepartmentDialog({ department, open, onClose }: { department: Department | null; open: boolean; onClose: () => void }) {
  const save = useSaveDepartment();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<DepartmentFormInput, unknown, DepartmentValues>({
    resolver: zodResolver(departmentSchema),
    values: { code: department?.code ?? "", name: department?.name ?? "", kind: department?.kind ?? ("" as DepartmentKind) },
  });

  const onSubmit = handleSubmit((body) => {
    setFormError(null);
    save.mutate(
      { id: department?.id, body, version: department?.version },
      { onSuccess: () => { onClose(); toast(department ? "Department saved" : "Department added"); }, onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "kind"])) },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={department ? `Edit ${department.name}` : "Add department"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="department-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : department ? "Save changes" : "Add department"}
          </Button>
        </>
      }
    >
      <form id="department-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
        <Field label="Name" htmlFor="dept-name" required error={errors.name?.message}>
          <Input id="dept-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Code" htmlFor="dept-code" required hint="Short and unique, for example GENMED." error={errors.code?.message}>
          <Input id="dept-code" className="max-w-48 font-mono uppercase" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Type" htmlFor="dept-kind" required error={errors.kind?.message}>
          <Select id="dept-kind" className="max-w-56" invalid={!!errors.kind} {...register("kind")}>
            <option value="">Choose a type</option>
            {DEPARTMENT_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {DEPARTMENT_KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

export function DepartmentsPage() {
  const canManage = usePermission("settings.masters.manage");
  const list = useListState({ filters: { kind: "" } });
  const departments = useDepartments({ ...list.query, kind: (list.filters.kind as DepartmentKind) || undefined });
  const save = useSaveDepartment();
  const [editing, setEditing] = useState<Department | null | undefined>(undefined);

  const columns: Column<Department>[] = [
    { key: "name", header: "Name", sortKey: "name", cell: (d) => <span className="font-semibold">{d.name}</span> },
    { key: "code", header: "Code", sortKey: "code", cell: (d) => <span className="font-mono">{d.code}</span> },
    { key: "kind", header: "Type", sortKey: "kind", cell: (d) => DEPARTMENT_KIND_LABELS[d.kind] },
    { key: "status", header: "Status", cell: (d) => (d.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Inactive</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Departments"
        description="Clinical and support departments of this branch"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add department
            </Button>
          )
        }
      />
      {save.isError && editing === undefined && <Alert tone="critical" title="Not changed">{save.error.message}</Alert>}
      <DataTable
        caption="Departments"
        columns={columns}
        rows={departments.data?.data}
        rowKey={(d) => d.id}
        loading={departments.isPending}
        busy={departments.isPlaceholderData}
        error={departments.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={departments.data && { ...departments.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || list.filters.kind ? "No departments match these filters." : "No departments yet. Add the first one."}
        actions={
          canManage
            ? (d) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(d)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: d.id, body: { isActive: !d.isActive }, version: d.version })}>
                    {d.isActive ? "Deactivate" : "Reactivate"}
                  </Button>
                </div>
              )
            : undefined
        }
        toolbar={
          <>
            <SearchInput label="Search departments" placeholder="Search by name or code" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by type" className="max-w-48" value={list.filters.kind} onChange={(e) => list.setFilter("kind", e.target.value)}>
              <option value="">All types</option>
              {DEPARTMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {DEPARTMENT_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </>
        }
      />
      <DepartmentDialog department={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />
    </>
  );
}
