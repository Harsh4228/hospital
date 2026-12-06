"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { formatDay } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAdjustStock, useLocationChoices } from "../hooks/use-inventory";
import {
  addStockSchema,
  addStockToBody,
  countStockSchema,
  removeStockSchema,
  type AddStockInput,
  type CountStockInput,
  type RemoveStockInput,
} from "../schemas/inventory-schemas";
import { ADD_REASONS, REASON_LABELS, REMOVE_REASONS, type InventoryItemDetail } from "../types";

export type AdjustMode = "ADD" | "REMOVE" | "COUNT";

const TITLES: Record<AdjustMode, string> = { ADD: "Add stock", REMOVE: "Remove stock", COUNT: "Correct a count" };
const DESCRIPTIONS: Record<AdjustMode, string> = {
  ADD: "Stock that did not come through Goods received: opening stock, found, or returned to the store.",
  REMOVE: "Stock that left without an indent: damaged, expired, lost, or used without a record.",
  COUNT: "Enter what is on the shelf. The difference from the records is booked as a count correction.",
};

const batchLabel = (b: InventoryItemDetail["batches"][number], unit: string) =>
  `${b.batchNumber ?? "No batch no."}${b.expiryDate ? `, expires ${formatDay(b.expiryDate)}` : ""} (${b.quantity} ${unit})`;

function AddForm({ item, onDone }: { item: InventoryItemDetail; onDone: () => void }) {
  const { hospital } = useSessionInfo();
  const adjust = useAdjustStock(item.id);
  const locations = useLocationChoices();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AddStockInput, unknown, Parameters<typeof addStockToBody>[0]>({
    resolver: zodResolver(addStockSchema),
    defaultValues: { reason: "" as AddStockInput["reason"], quantity: "", batchNumber: "", expiryDate: "", unitCost: "", locationId: "", note: "" },
  });
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    adjust.mutate(addStockToBody(values), {
      onSuccess: () => {
        onDone();
        toast(`Added ${values.quantity} ${item.unit} of ${item.name}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["reason", "quantity", "batchNumber", "expiryDate", "locationId", "note"])),
    });
  });
  return (
    <form id="adjust-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {formError && (
        <div className="sm:col-span-2">
          <Alert tone="critical" title="Not added">
            {formError}
          </Alert>
        </div>
      )}
      <Field label="Reason" htmlFor="adj-reason" required error={errors.reason?.message}>
        <Select id="adj-reason" invalid={!!errors.reason} {...register("reason")}>
          <option value="">Choose a reason</option>
          {ADD_REASONS.map((r) => (
            <option key={r} value={r}>
              {REASON_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={`Quantity (${item.unit})`} htmlFor="adj-qty" required error={errors.quantity?.message}>
        <Input id="adj-qty" inputMode="numeric" className="max-w-32 font-mono" invalid={!!errors.quantity} {...register("quantity")} />
      </Field>
      <Field label="Batch number" htmlFor="adj-batch" error={errors.batchNumber?.message}>
        <Input id="adj-batch" className="font-mono" invalid={!!errors.batchNumber} {...register("batchNumber")} />
      </Field>
      <Field label="Expiry" htmlFor="adj-expiry" error={errors.expiryDate?.message}>
        <DatePicker id="adj-expiry" invalid={!!errors.expiryDate} {...register("expiryDate")} />
      </Field>
      <Field label={`Unit cost (${hospital.currency})`} htmlFor="adj-cost" hint="For stock value. Leave empty if unknown." error={errors.unitCost?.message}>
        <Input id="adj-cost" inputMode="decimal" className="max-w-40 font-mono" invalid={!!errors.unitCost} {...register("unitCost")} />
      </Field>
      <Field label="Put in" htmlFor="adj-loc" error={errors.locationId?.message}>
        <Select id="adj-loc" invalid={!!errors.locationId} {...register("locationId")}>
          <option value="">{item.location ? `Usual place (${item.location.name})` : "No set place"}</option>
          {locations.data?.data.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Note (optional)" htmlFor="adj-note" error={errors.note?.message} className="sm:col-span-2">
        <Input id="adj-note" invalid={!!errors.note} {...register("note")} />
      </Field>
    </form>
  );
}

function RemoveForm({ item, onDone }: { item: InventoryItemDetail; onDone: () => void }) {
  const adjust = useAdjustStock(item.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RemoveStockInput, unknown, z.output<typeof removeStockSchema>>({
    resolver: zodResolver(removeStockSchema),
    defaultValues: { reason: "" as RemoveStockInput["reason"], quantity: "", batchId: "", note: "" },
  });
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    adjust.mutate(
      { kind: "REMOVE", ...values },
      {
        onSuccess: () => {
          onDone();
          toast(`Removed ${values.quantity} ${item.unit} of ${item.name}`);
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["reason", "quantity", "batchId", "note"])),
      },
    );
  });
  return (
    <form id="adjust-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {formError && (
        <div className="sm:col-span-2">
          <Alert tone="critical" title="Not removed">
            {formError}
          </Alert>
        </div>
      )}
      <Field label="Reason" htmlFor="adj-reason" required error={errors.reason?.message}>
        <Select id="adj-reason" invalid={!!errors.reason} {...register("reason")}>
          <option value="">Choose a reason</option>
          {REMOVE_REASONS.map((r) => (
            <option key={r} value={r}>
              {REASON_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={`Quantity (${item.unit})`} htmlFor="adj-qty" required hint={`${item.quantityOnHand} in stock`} error={errors.quantity?.message}>
        <Input id="adj-qty" inputMode="numeric" className="max-w-32 font-mono" invalid={!!errors.quantity} {...register("quantity")} />
      </Field>
      <Field label="From batch" htmlFor="adj-from" error={errors.batchId?.message} className="sm:col-span-2">
        <Select id="adj-from" invalid={!!errors.batchId} {...register("batchId")}>
          <option value="">Earliest expiry first</option>
          {item.batches.map((b) => (
            <option key={b.id} value={b.id}>
              {batchLabel(b, item.unit)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Note (optional)" htmlFor="adj-note" hint="For example: dropped in the ward, packaging torn." error={errors.note?.message} className="sm:col-span-2">
        <Input id="adj-note" invalid={!!errors.note} {...register("note")} />
      </Field>
    </form>
  );
}

function CountForm({ item, onDone }: { item: InventoryItemDetail; onDone: () => void }) {
  const adjust = useAdjustStock(item.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CountStockInput, unknown, z.output<typeof countStockSchema>>({
    resolver: zodResolver(countStockSchema),
    defaultValues: { countedQuantity: "", batchId: "", note: "" },
  });
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    adjust.mutate(
      { kind: "COUNT", ...values },
      {
        onSuccess: () => {
          onDone();
          toast(`Count of ${item.name} corrected`);
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["countedQuantity", "batchId", "note"])),
      },
    );
  });
  return (
    <form id="adjust-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {formError && (
        <div className="sm:col-span-2">
          <Alert tone="critical" title="Not corrected">
            {formError}
          </Alert>
        </div>
      )}
      <Field label="Counting" htmlFor="adj-scope" error={errors.batchId?.message} className="sm:col-span-2">
        <Select id="adj-scope" invalid={!!errors.batchId} {...register("batchId")}>
          <option value="">The whole item ({item.quantityOnHand} {item.unit} on record)</option>
          {item.batches.map((b) => (
            <option key={b.id} value={b.id}>
              {batchLabel(b, item.unit)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={`On the shelf (${item.unit})`} htmlFor="adj-counted" required error={errors.countedQuantity?.message}>
        <Input id="adj-counted" inputMode="numeric" className="max-w-32 font-mono" invalid={!!errors.countedQuantity} {...register("countedQuantity")} />
      </Field>
      <Field label="Note (optional)" htmlFor="adj-note" hint="For example: monthly stock take." error={errors.note?.message}>
        <Input id="adj-note" invalid={!!errors.note} {...register("note")} />
      </Field>
    </form>
  );
}

// One dialog for the three hand-made stock changes; the API turns each into ADJ-... with a reason.
export function AdjustStockDialog({ item, mode, onClose }: { item: InventoryItemDetail; mode: AdjustMode | null; onClose: () => void }) {
  return (
    <Dialog
      open={mode !== null}
      onClose={onClose}
      title={mode ? `${TITLES[mode]}: ${item.name}` : ""}
      description={mode ? DESCRIPTIONS[mode] : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="adjust-form">
            {mode ? TITLES[mode] : "Save"}
          </Button>
        </>
      }
    >
      {mode === "ADD" && <AddForm item={item} onDone={onClose} />}
      {mode === "REMOVE" && <RemoveForm item={item} onDone={onClose} />}
      {mode === "COUNT" && <CountForm item={item} onDone={onClose} />}
    </Dialog>
  );
}
