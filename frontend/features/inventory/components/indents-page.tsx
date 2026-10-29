"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardPlus, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useIndents, useItemChoices, useRaiseIndent } from "../hooks/use-inventory";
import { indentSchema, type IndentBody, type IndentFormInput } from "../schemas/inventory-schemas";
import { INDENT_STATUS, INDENT_STATUSES, type IndentStatus, type IndentSummary } from "../types";

const EMPTY_LINE = { itemId: "", quantity: "" };

// A ward or department asks the store for items. The store then issues them on the indent page.
function RaiseIndentDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const departments = useActiveDepartments();
  const items = useItemChoices();
  const raise = useRaiseIndent();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<IndentFormInput, unknown, IndentBody>({
    resolver: zodResolver(indentSchema),
    defaultValues: { departmentId: "", note: "", lines: [EMPTY_LINE] },
  });
  const lines = useFieldArray({ control, name: "lines" });

  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };

  const onSubmit = handleSubmit((body) => {
    setFormError(null);
    raise.mutate(body, {
      onSuccess: (indent) => {
        close();
        toast(`Indent ${indent.indentNumber} raised`);
        router.push(`/inventory/indents/${indent.id}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["departmentId", "note"])),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Raise an indent"
      description="Ask the store for what your department needs. A number (IND) is given when you save."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="indent-form" disabled={raise.isPending}>
            {raise.isPending ? "Raising…" : "Raise indent"}
          </Button>
        </>
      }
    >
      <form id="indent-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not raised">
            {formError}
          </Alert>
        )}
        <Field label="For department" htmlFor="ind-dept" required error={errors.departmentId?.message}>
          <Select id="ind-dept" invalid={!!errors.departmentId} {...register("departmentId")}>
            <option value="">Choose the department</option>
            {departments.data?.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-label font-medium text-ink">Items</legend>
          {(errors.lines?.root?.message ?? errors.lines?.message) && (
            <p className="text-label font-medium text-critical">{errors.lines?.root?.message ?? errors.lines?.message}</p>
          )}
          {lines.fields.map((field, index) => {
            const e = errors.lines?.[index];
            return (
              <div key={field.id} className="grid grid-cols-[1fr_7rem_auto] items-start gap-2">
                <Field label="Item" htmlFor={`ind-${index}-item`} error={e?.itemId?.message}>
                  <Select id={`ind-${index}-item`} invalid={!!e?.itemId} {...register(`lines.${index}.itemId`)}>
                    <option value="">Choose an item</option>
                    {items.data?.data.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Quantity" htmlFor={`ind-${index}-qty`} error={e?.quantity?.message}>
                  <Input id={`ind-${index}-qty`} inputMode="numeric" className="font-mono" invalid={!!e?.quantity} {...register(`lines.${index}.quantity`)} />
                </Field>
                <div className="pt-6">
                  <Button variant="ghost" size="sm" disabled={lines.fields.length === 1} onClick={() => lines.remove(index)} aria-label={`Remove item ${index + 1}`}>
                    <Trash2 size={16} aria-hidden />
                  </Button>
                </div>
              </div>
            );
          })}
          <Button variant="secondary" size="sm" className="w-fit" onClick={() => lines.append(EMPTY_LINE)}>
            <Plus size={16} aria-hidden /> Add another item
          </Button>
        </fieldset>
        <Field label="Note (optional)" htmlFor="ind-note" hint="For example: needed for tomorrow's theatre list." error={errors.note?.message}>
          <Input id="ind-note" invalid={!!errors.note} {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function IndentsPage() {
  const { hospital } = useSessionInfo();
  const canRaise = usePermission("inventory.indents.create");
  const list = useListState({ filters: { status: "" } });
  const indents = useIndents({ ...list.query, status: (list.filters.status as IndentStatus) || undefined });
  const [raising, setRaising] = useState(false);

  const columns: Column<IndentSummary>[] = [
    {
      key: "number",
      header: "Indent",
      sortKey: "indentNumber",
      cell: (i) => (
        <Link href={`/inventory/indents/${i.id}`} className="font-mono font-semibold text-ink hover:text-primary hover:underline">
          {i.indentNumber}
        </Link>
      ),
    },
    { key: "dept", header: "Department", cell: (i) => i.department.name ?? <span className="text-ink-muted">—</span> },
    { key: "by", header: "Requested by", cell: (i) => i.requestedByName ?? <span className="text-ink-muted">—</span> },
    { key: "at", header: "Requested", sortKey: "requestedAt", cell: (i) => <span className="font-mono text-label">{formatDateTime(i.requestedAt, hospital.timezone)}</span> },
    { key: "lines", header: "Items", numeric: true, cell: (i) => i.lineCount },
    { key: "status", header: "Status", cell: (i) => <StatusPill tone={INDENT_STATUS[i.status].tone}>{INDENT_STATUS[i.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Indents"
        description="What departments ask the store for"
        actions={
          canRaise && (
            <Button onClick={() => setRaising(true)}>
              <ClipboardPlus size={18} aria-hidden /> Raise indent
            </Button>
          )
        }
      />
      <DataTable
        caption="Indents"
        columns={columns}
        rows={indents.data?.data}
        rowKey={(i) => i.id}
        rowHref={(i) => `/inventory/indents/${i.id}`}
        loading={indents.isPending}
        busy={indents.isPlaceholderData}
        error={indents.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={indents.data && { ...indents.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || list.filters.status ? "No indents match these filters." : "No indents yet."}
        toolbar={
          <>
            <SearchInput label="Search indents" placeholder="Search by indent number" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by status" className="max-w-48" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">All statuses</option>
              {INDENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {INDENT_STATUS[s].label}
                </option>
              ))}
            </Select>
          </>
        }
      />
      {canRaise && <RaiseIndentDialog open={raising} onClose={() => setRaising(false)} />}
    </>
  );
}
