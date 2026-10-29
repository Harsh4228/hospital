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
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatMoney } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useLocations, useSaveLocation } from "../hooks/use-inventory";
import { locationSchema, type LocationBody, type LocationFormInput } from "../schemas/inventory-schemas";
import type { StorageLocation } from "../types";

function LocationDialog({ location, open, onClose }: { location: StorageLocation | null; open: boolean; onClose: () => void }) {
  const save = useSaveLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LocationFormInput, unknown, LocationBody>({
    resolver: zodResolver(locationSchema),
    values: { code: location?.code ?? "", name: location?.name ?? "", description: location?.description ?? "" },
  });

  const onSubmit = handleSubmit((body) => {
    setFormError(null);
    save.mutate(
      { id: location?.id, body, version: location?.version },
      {
        onSuccess: () => {
          onClose();
          toast(location ? "Location saved" : "Location added");
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "description"])),
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={location ? `Edit ${location.name}` : "Add location"}
      description="A room, rack or shelf where stock is kept."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="location-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : location ? "Save changes" : "Add location"}
          </Button>
        </>
      }
    >
      <form id="location-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-[1fr_2fr]">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not saved">
              {formError}
            </Alert>
          </div>
        )}
        <Field label="Code" htmlFor="loc-code" required hint="For example MAIN-R1." error={errors.code?.message}>
          <Input id="loc-code" className="font-mono uppercase" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Name" htmlFor="loc-name" required error={errors.name?.message}>
          <Input id="loc-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Description (optional)" htmlFor="loc-desc" hint="Where it is, so new staff can find it." error={errors.description?.message} className="sm:col-span-2">
          <Input id="loc-desc" invalid={!!errors.description} {...register("description")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Where the store keeps stock, with what each place holds now.
export function LocationsPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("inventory.items.manage");
  const list = useListState({ filters: { status: "true" } });
  const locations = useLocations({ ...list.query, isActive: list.filters.status === "" ? undefined : list.filters.status === "true" });
  const save = useSaveLocation();
  const [editing, setEditing] = useState<StorageLocation | null | undefined>(undefined);

  const columns: Column<StorageLocation>[] = [
    {
      key: "name",
      header: "Location",
      sortKey: "name",
      cell: (l) => (
        <div>
          <div className="font-semibold">{l.name}</div>
          {l.description && <div className="text-caption text-ink-muted">{l.description}</div>}
        </div>
      ),
    },
    { key: "code", header: "Code", sortKey: "code", cell: (l) => <span className="font-mono">{l.code}</span> },
    { key: "batches", header: "Batches", numeric: true, cell: (l) => <span className="font-mono">{l.batches.toLocaleString("en-IN")}</span> },
    { key: "units", header: "Units", numeric: true, cell: (l) => <span className="font-mono">{l.units.toLocaleString("en-IN")}</span> },
    { key: "value", header: "Value", numeric: true, cell: (l) => <span className="font-mono">{formatMoney(l.valueMinor, hospital.currency)}</span> },
    { key: "status", header: "Status", cell: (l) => (l.isActive ? <StatusPill tone="success">In use</StatusPill> : <StatusPill tone="neutral">Not in use</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Storage locations"
        description="Rooms, racks and shelves where stock is kept"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add location
            </Button>
          )
        }
      />
      {save.isError && editing === undefined && (
        <Alert tone="critical" title="Not changed">
          {save.error.message}
        </Alert>
      )}
      <DataTable
        caption="Storage locations"
        columns={columns}
        rows={locations.data?.data}
        rowKey={(l) => l.id}
        loading={locations.isPending}
        busy={locations.isPlaceholderData}
        error={locations.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={locations.data && { ...locations.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "No location matches." : "No locations yet. Add the rooms or racks where stock is kept."}
        actions={
          canManage
            ? (l) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(l)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: l.id, body: { isActive: !l.isActive }, version: l.version })}>
                    {l.isActive ? "Stop using" : "Use again"}
                  </Button>
                </div>
              )
            : undefined
        }
        toolbar={
          <>
            <SearchInput label="Search locations" placeholder="Name or code" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by status" className="max-w-40" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="true">In use</option>
              <option value="false">Not in use</option>
              <option value="">All</option>
            </Select>
          </>
        }
      />
      {canManage && <LocationDialog location={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />}
    </>
  );
}
