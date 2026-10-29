"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import Link from "next/link";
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
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useItems, useLocationChoices, useSaveItem, useSupplierChoices } from "../hooks/use-inventory";
import { itemSchema, type ItemBody, type ItemFormInput } from "../schemas/inventory-schemas";
import { CATEGORY_LABELS, INVENTORY_CATEGORIES, type InventoryCategory, type InventoryItem } from "../types";

// The stock figure with its state in words: low stock is warning (needs attention soon), none
// left is critical (care can stop), so the meaning never rests on colour alone.
export function StockLevel({ item }: { item: Pick<InventoryItem, "quantityOnHand" | "unit" | "lowStock"> }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      <span className="font-mono">
        {item.quantityOnHand.toLocaleString("en-IN")} <span className="font-sans text-label text-ink-muted">{item.unit}</span>
      </span>
      {item.quantityOnHand === 0 ? <StatusPill tone="critical">Out of stock</StatusPill> : item.lowStock ? <StatusPill tone="warning">Low stock</StatusPill> : null}
    </span>
  );
}

const FIELDS = ["code", "name", "category", "unit", "reorderLevel", "reorderQuantity", "locationId", "preferredSupplierId"];

export function ItemDialog({ item, open, onClose }: { item: InventoryItem | null; open: boolean; onClose: () => void }) {
  const save = useSaveItem();
  const locations = useLocationChoices();
  const suppliers = useSupplierChoices();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ItemFormInput, unknown, ItemBody>({
    resolver: zodResolver(itemSchema),
    values: {
      code: item?.code ?? "",
      name: item?.name ?? "",
      category: item?.category ?? ("" as InventoryCategory),
      unit: item?.unit ?? "",
      reorderLevel: String(item?.reorderLevel ?? 0),
      reorderQuantity: String(item?.reorderQuantity ?? 0),
      locationId: item?.location?.id ?? "",
      preferredSupplierId: item?.preferredSupplier?.id ?? "",
    },
  });

  const onSubmit = handleSubmit((body) => {
    setFormError(null);
    save.mutate(
      { id: item?.id, body, version: item?.version },
      {
        onSuccess: () => {
          onClose();
          toast(item ? "Item saved" : "Item added");
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, FIELDS)),
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={item ? `Edit ${item.name}` : "Add store item"}
      description="Stock comes in through Goods received; set the level that should warn you to reorder."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="item-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : item ? "Save changes" : "Add item"}
          </Button>
        </>
      }
    >
      <form id="item-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not saved">
              {formError}
            </Alert>
          </div>
        )}
        <Field label="Name" htmlFor="item-name" required error={errors.name?.message} className="sm:col-span-2">
          <Input id="item-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Code" htmlFor="item-code" required hint="Short and unique, for example GAUZE-10." error={errors.code?.message}>
          <Input id="item-code" className="font-mono uppercase" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Category" htmlFor="item-category" required error={errors.category?.message}>
          <Select id="item-category" invalid={!!errors.category} {...register("category")}>
            <option value="">Choose a category</option>
            {INVENTORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Counted in" htmlFor="item-unit" required hint="piece, box, pack, roll, pair ..." error={errors.unit?.message}>
          <Input id="item-unit" className="max-w-48" invalid={!!errors.unit} {...register("unit")} />
        </Field>
        <Field label="Reorder level" htmlFor="item-reorder" hint="Warn at or below this. 0: no warning." error={errors.reorderLevel?.message}>
          <Input id="item-reorder" inputMode="numeric" className="max-w-32 font-mono" invalid={!!errors.reorderLevel} {...register("reorderLevel")} />
        </Field>
        <Field label="Usually order" htmlFor="item-reorder-qty" hint="How many at a time. 0: suggest topping up to twice the reorder level." error={errors.reorderQuantity?.message}>
          <Input id="item-reorder-qty" inputMode="numeric" className="max-w-32 font-mono" invalid={!!errors.reorderQuantity} {...register("reorderQuantity")} />
        </Field>
        <Field label="Kept in" htmlFor="item-location" hint="Its usual place in the store." error={errors.locationId?.message}>
          <Select id="item-location" invalid={!!errors.locationId} {...register("locationId")}>
            <option value="">No set place</option>
            {locations.data?.data.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Preferred supplier" htmlFor="item-supplier" hint="Shown on the reorder list." error={errors.preferredSupplierId?.message} className="sm:col-span-2">
          <Select id="item-supplier" invalid={!!errors.preferredSupplierId} {...register("preferredSupplierId")}>
            <option value="">None</option>
            {suppliers.data?.data.map((sup) => (
              <option key={sup.id} value={sup.id}>
                {sup.name}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

export function StockPage() {
  const canManage = usePermission("inventory.items.manage");
  const list = useListState({ filters: { category: "", show: "active", locationId: "" } });
  const { category, show, locationId } = list.filters;
  const locations = useLocationChoices();
  const items = useItems({
    ...list.query,
    category: (category as InventoryCategory) || undefined,
    isActive: show === "inactive" ? false : show === "all" ? undefined : true,
    lowStock: show === "low" ? true : undefined,
    locationId: locationId || undefined,
  });
  const save = useSaveItem();
  const [editing, setEditing] = useState<InventoryItem | null | undefined>(undefined);

  const columns: Column<InventoryItem>[] = [
    { key: "code", header: "Code", sortKey: "code", cell: (i) => <span className="font-mono">{i.code}</span> },
    {
      key: "name",
      header: "Item",
      sortKey: "name",
      cell: (i) => (
        <div>
          <Link href={`/inventory/items/${i.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
            {i.name}
          </Link>
          <div className="text-caption text-ink-muted">{CATEGORY_LABELS[i.category]}</div>
        </div>
      ),
    },
    { key: "stock", header: "In stock", numeric: true, sortKey: "quantityOnHand", cell: (i) => <StockLevel item={i} /> },
    { key: "location", header: "Kept in", cell: (i) => i.location?.name ?? <span className="text-ink-muted">—</span> },
    { key: "reorder", header: "Reorder at", numeric: true, cell: (i) => (i.reorderLevel > 0 ? i.reorderLevel.toLocaleString("en-IN") : <span className="text-ink-muted">—</span>) },
    { key: "status", header: "Status", cell: (i) => (i.isActive ? <StatusPill tone="success">In use</StatusPill> : <StatusPill tone="neutral">Not in use</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Items"
        description="Everything the central store keeps, with stock and where it is kept"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add item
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
        caption="Store stock"
        columns={columns}
        rows={items.data?.data}
        rowKey={(i) => i.id}
        rowHref={(i) => `/inventory/items/${i.id}`}
        loading={items.isPending}
        busy={items.isPlaceholderData}
        error={items.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={items.data && { ...items.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || category || locationId || show !== "active" ? "No items match these filters." : "No items yet. Add what the store keeps, then record goods received."}
        actions={
          canManage
            ? (i) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(i)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: i.id, body: { isActive: !i.isActive }, version: i.version })}>
                    {i.isActive ? "Stop using" : "Use again"}
                  </Button>
                </div>
              )
            : undefined
        }
        toolbar={
          <>
            <SearchInput label="Search items" placeholder="Search by name or code" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by category" className="max-w-52" value={category} onChange={(e) => list.setFilter("category", e.target.value)}>
              <option value="">All categories</option>
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
            <Select aria-label="Filter by location" className="max-w-52" value={locationId} onChange={(e) => list.setFilter("locationId", e.target.value)}>
              <option value="">All locations</option>
              {locations.data?.data.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
            <Select aria-label="Which items" className="max-w-48" value={show} onChange={(e) => list.setFilter("show", e.target.value)}>
              <option value="active">In use</option>
              <option value="low">Low stock only</option>
              <option value="inactive">Not in use</option>
              <option value="all">All items</option>
            </Select>
          </>
        }
      />
      {canManage && <ItemDialog item={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />}
    </>
  );
}
