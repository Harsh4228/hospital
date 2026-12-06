"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { SkeletonList } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCycles, useSets, useStartCycle } from "../hooks/use-cssd";
import { cycleSchema, toCycleBody, type CycleFormInput, type CycleFormValues } from "../schemas/cssd-schemas";
import { CYCLE_STATUS, CYCLE_STATUSES, INDICATOR, METHOD_LABELS, METHODS, setState, type CssdCycle, type CycleStatus } from "../types";

const PICK = { page: 1, pageSize: 100 } as const;

// Sets that can go into a load: back dirty, recalled and back in CSSD, or sterile but expired.
function useLoadableSets(enabled: boolean) {
  const dirty = useSets({ ...PICK, status: "DIRTY" }, enabled);
  const recalled = useSets({ ...PICK, status: "NEEDS_REPROCESSING" }, enabled);
  const expired = useSets({ ...PICK, expired: "true" }, enabled);
  const rows = [...(dirty.data?.data ?? []), ...(recalled.data?.data ?? []).filter((s) => !s.issuedTo), ...(expired.data?.data ?? [])];
  return { rows, isPending: dirty.isPending || recalled.isPending || expired.isPending };
}

function StartCycleDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const start = useStartCycle();
  const loadable = useLoadableSets(true);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CycleFormInput, unknown, CycleFormValues>({
    resolver: zodResolver(cycleSchema),
    defaultValues: { sterilizerName: "", loadNumber: "", method: "STEAM", setIds: [], note: "" },
  });
  const submit = handleSubmit((v) => {
    setFormError(null);
    start.mutate(toCycleBody(v), {
      onSuccess: (c) => {
        toast(`${c.cycleNumber} started with ${c.sets.length} sets`);
        onClose();
        router.push(`/cssd/cycles/${c.id}`);
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["sterilizerName", "loadNumber", "method", "setIds", "note"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Start a sterilisation cycle"
      description="Load returned, recalled or expired sets. They are sterile once the chemical indicator passes."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cssd-cycle-form" disabled={start.isPending}>
            Start cycle
          </Button>
        </>
      }
    >
      <form id="cssd-cycle-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Cycle not started">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Steriliser" htmlFor="cssd-cy-sterilizer" required hint="E.g. Autoclave 1" error={errors.sterilizerName?.message}>
            <Input id="cssd-cy-sterilizer" invalid={!!errors.sterilizerName} {...register("sterilizerName")} />
          </Field>
          <Field label="Load number" htmlFor="cssd-cy-load" required error={errors.loadNumber?.message}>
            <Input id="cssd-cy-load" className="font-mono" invalid={!!errors.loadNumber} {...register("loadNumber")} />
          </Field>
          <Field label="Method" htmlFor="cssd-cy-method" required error={errors.method?.message}>
            <Select id="cssd-cy-method" {...register("method")}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-label font-medium">Sets in this load</legend>
          {errors.setIds?.message && <p className="text-label font-medium text-critical">{errors.setIds.message}</p>}
          {loadable.isPending ? (
            <SkeletonList rows={3} />
          ) : loadable.rows.length === 0 ? (
            <p className="text-label text-ink-muted">No set is waiting for sterilisation.</p>
          ) : (
            <Controller
              control={control}
              name="setIds"
              render={({ field }) => (
                <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-md border border-border p-3">
                  {loadable.rows.map((s) => {
                    const state = setState(s);
                    return (
                      <li key={s.id} className="flex items-center justify-between gap-3">
                        <Checkbox
                          id={`cssd-cy-set-${s.id}`}
                          label={
                            <>
                              <span className="font-mono font-semibold">{s.code}</span> {s.name}
                            </>
                          }
                          checked={field.value.includes(s.id)}
                          onChange={(e) => field.onChange(e.target.checked ? [...field.value, s.id] : field.value.filter((id) => id !== s.id))}
                        />
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                      </li>
                    );
                  })}
                </ul>
              )}
            />
          )}
        </fieldset>
        <Field label="Note (optional)" htmlFor="cssd-cy-note">
          <Input id="cssd-cy-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function CyclesPage() {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const canManage = usePermission("cssd.manage");
  const list = useListState({ filters: { status: "" } });
  const cycles = useCycles({ ...list.query, status: (list.filters.status || undefined) as CycleStatus | undefined });
  const [starting, setStarting] = useState(false);

  const columns: Column<CssdCycle>[] = [
    { key: "number", header: "Cycle", sortKey: "cycleNumber", cell: (c) => <span className="font-mono font-semibold">{c.cycleNumber}</span> },
    {
      key: "sterilizer",
      header: "Steriliser and load",
      cell: (c) => (
        <span className="flex flex-col">
          <span>{c.sterilizerName}</span>
          <span className="text-caption text-ink-muted">
            Load <span className="font-mono">{c.loadNumber}</span>, {METHOD_LABELS[c.method]}
          </span>
        </span>
      ),
    },
    { key: "started", header: "Started", sortKey: "startedAt", cell: (c) => <span className="font-mono text-label">{formatDateTime(c.startedAt, tz)}</span> },
    { key: "sets", header: "Sets", numeric: true, cell: (c) => c.sets.length },
    {
      key: "indicators",
      header: "Indicators",
      cell: (c) => (
        <span className="flex flex-col gap-0.5 text-caption">
          <span>Chemical: {INDICATOR[c.chemicalResult].label}</span>
          <span>Biological: {INDICATOR[c.biologicalResult].label}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (c) =>
        c.recalledAtDepartments > 0 ? (
          <StatusPill tone="critical">{`Failed: ${c.recalledAtDepartments} sets still at departments`}</StatusPill>
        ) : (
          <StatusPill tone={CYCLE_STATUS[c.status].tone}>{CYCLE_STATUS[c.status].label}</StatusPill>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Sterilisation cycles"
        description="Each load, its sets, and its chemical and biological indicator results. A failed indicator recalls the whole load."
        actions={
          canManage && (
            <Button onClick={() => setStarting(true)}>
              <Plus size={18} aria-hidden /> Start cycle
            </Button>
          )
        }
      />
      <DataTable
        caption="Sterilisation cycles"
        columns={columns}
        rows={cycles.data?.data}
        rowKey={(c) => c.id}
        rowHref={(c) => `/cssd/cycles/${c.id}`}
        loading={cycles.isPending}
        busy={cycles.isPlaceholderData}
        error={cycles.error?.message}
        emptyMessage="No cycle yet."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a cycle" placeholder="Cycle number, steriliser or load" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="cssd-cycle-filter">
              <Select id="cssd-cycle-filter" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">All cycles</option>
                {CYCLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CYCLE_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={cycles.data && { ...cycles.data.meta, onPageChange: list.setPage }}
      />
      {starting && <StartCycleDialog onClose={() => setStarting(false)} />}
    </>
  );
}
