"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { useServices } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input } from "@/shared/components/field";
import { SearchInput } from "@/shared/components/search-input";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { formatMoney, formatRate, minorToInput } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { billFormToBody, billSchema, previewTotals, type BillBody, type BillFormInput, type BillFormValues, type BillLineInput } from "../schemas/billing-schemas";
import type { BillDetail } from "../types";
import { BillTotals } from "./bill-totals";

// Finds services in the service master as the user types; a click adds one to the bill.
function ServicePicker({ onPick, rates }: { onPick: (line: BillLineInput) => void; rates?: Map<string, number> }) {
  const { hospital } = useSessionInfo();
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const services = useServices({ page: 1, pageSize: 8, search: term || undefined, isActive: true });
  const rows = services.data?.data ?? [];
  return (
    <div className="flex flex-col gap-2">
      <SearchInput label="Find a service" placeholder="Service name or code" value={search} onChange={setSearch} />
      {term && (
        <ul aria-label="Services found" className="flex flex-col divide-y divide-border rounded-sm border border-border bg-surface">
          {rows.length === 0 && !services.isPending && <li className="px-3 py-2 text-ink-muted">No service matches. Services are set up in Hospital setup.</li>}
          {rows.map((s) => {
            const price = rates?.get(s.id) ?? s.priceMinor;
            return (
            <li key={s.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-surface-sunken"
                onClick={() => {
                  onPick({ serviceId: s.id, name: s.name, unitPriceMinor: price, taxRateBasisPoints: s.tax?.rateBasisPoints ?? 0, quantity: "1", discount: "" });
                  setSearch("");
                }}
              >
                <span>
                  <span className="font-medium">{s.name}</span>
                </span>
                <span className="font-mono text-label">
                  {formatMoney(price, hospital.currency)}
                  {price !== s.priceMinor && <span className="font-sans text-caption text-ink-muted"> tariff, master {formatMoney(s.priceMinor, hospital.currency)}</span>}
                  {s.tax ? <span className="font-sans text-caption text-ink-muted"> + {s.tax.name}</span> : null}
                </span>
              </button>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function linesOf(bill: BillDetail): BillLineInput[] {
  return bill.items.map((i) => ({
    serviceId: i.serviceId ?? undefined,
    lineId: i.serviceId ? undefined : i.id,
    name: i.name,
    unitPriceMinor: i.unitPriceMinor,
    taxRateBasisPoints: i.taxRateBasisPoints,
    quantity: String(i.quantity),
    discount: i.discountMinor > 0 ? minorToInput(i.discountMinor) : "",
  }));
}

// The lines of a draft bill: services from the master, quantity and an optional discount each,
// with the total worked out as you type. Saving sends the lines; the API prices them.
export function BillEditor({
  initial,
  submitLabel,
  submitting,
  onSubmit,
  extraActions,
  rates,
  children,
}: {
  initial?: { lines: BillLineInput[]; discountReason: string | null; note: string | null };
  submitLabel: string;
  submitting: boolean;
  onSubmit: (body: BillBody, handlers: { onError: (error: unknown) => void }) => void;
  // Buttons beside Save. A function gets `dirty`: true while there are changes not yet saved,
  // so an action such as Finalise cannot run on the saved bill while the screen shows another.
  extraActions?: React.ReactNode | ((state: { dirty: boolean }) => React.ReactNode);
  // Prices of the bill's tariff by service id; services without one use the master price.
  rates?: Map<string, number>;
  // Shown above the service search, e.g. the tariff choice on a new bill.
  children?: React.ReactNode;
}) {
  const { hospital } = useSessionInfo();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<BillFormInput, unknown, BillFormValues>({
    resolver: zodResolver(billSchema),
    defaultValues: { lines: initial?.lines ?? [], discountReason: initial?.discountReason ?? "", note: initial?.note ?? "" },
  });
  const lines = useFieldArray({ control, name: "lines" });
  const watched = useWatch({ control, name: "lines" }) ?? [];
  const totals = previewTotals(watched);
  const discounted = totals.discountMinor > 0;

  const submit = handleSubmit((values) => {
    setFormError(null);
    onSubmit(billFormToBody(values), { onError: (error) => setFormError(applyApiErrors(error, setError, ["discountReason", "note"])) });
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      {formError && (
        <Alert tone="critical" title="Not saved">
          {formError}
        </Alert>
      )}
      {children}
      <ServicePicker rates={rates} onPick={(line) => lines.append(line)} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-section-title">Services on this bill</legend>
        {errors.lines?.message && <p className="text-label font-medium text-critical">{errors.lines.message}</p>}
        {errors.lines?.root?.message && <p className="text-label font-medium text-critical">{errors.lines.root.message}</p>}
        {lines.fields.length === 0 && <p className="text-ink-muted">No services yet. Find one above to add it.</p>}
        {lines.fields.map((field, index) => {
          const line = watched[index] ?? field;
          const e = errors.lines?.[index];
          const linePreview = previewTotals([line]);
          return (
            <div key={field.id} className="grid items-start gap-3 rounded-md border border-border bg-ground p-3 sm:grid-cols-[2fr_0.7fr_1fr_1fr_auto]">
              <div className="flex flex-col gap-1">
                <span className="font-medium">{line.name}</span>
                <span className="text-caption text-ink-muted">
                  {formatMoney(line.unitPriceMinor, hospital.currency)} each{line.taxRateBasisPoints > 0 ? `, tax ${formatRate(line.taxRateBasisPoints)}` : ", no tax"}
                </span>
              </div>
              <Field label="Quantity" htmlFor={`l-${index}-qty`} error={e?.quantity?.message}>
                <Input id={`l-${index}-qty`} inputMode="numeric" className="font-mono" invalid={!!e?.quantity} {...register(`lines.${index}.quantity`)} />
              </Field>
              <Field label={`Discount (${hospital.currency})`} htmlFor={`l-${index}-disc`} error={e?.discount?.message}>
                <Input id={`l-${index}-disc`} inputMode="decimal" className="font-mono" invalid={!!e?.discount} {...register(`lines.${index}.discount`)} />
              </Field>
              <div className="flex flex-col gap-1 sm:items-end">
                <span className="text-label font-medium text-ink-muted">Line total</span>
                <span className="font-mono text-body">{formatMoney(linePreview.totalMinor, hospital.currency)}</span>
              </div>
              <div className="flex h-full items-end">
                <Button variant="ghost" size="sm" onClick={() => lines.remove(index)} aria-label={`Remove ${line.name}`}>
                  <Trash2 size={16} aria-hidden /> Remove
                </Button>
              </div>
            </div>
          );
        })}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-4">
          {discounted && (
            <Field label="Reason for the discount" htmlFor="bill-disc-reason" required hint="Someone who approves discounts finalises the bill." error={errors.discountReason?.message}>
              <Input id="bill-disc-reason" invalid={!!errors.discountReason} {...register("discountReason")} />
            </Field>
          )}
          <Field label="Note (optional)" htmlFor="bill-note" error={errors.note?.message}>
            <Input id="bill-note" invalid={!!errors.note} {...register("note")} />
          </Field>
        </div>
        <BillTotals totals={totals} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={submitting}>
          {initial ? <Save size={18} aria-hidden /> : <Plus size={18} aria-hidden />} {submitting ? "Saving…" : submitLabel}
        </Button>
        {typeof extraActions === "function" ? extraActions({ dirty: isDirty }) : extraActions}
      </div>
    </form>
  );
}
