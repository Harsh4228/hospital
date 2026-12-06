"use client";

import { useState, type Ref } from "react";
import { Combobox, type ComboboxOption } from "@/shared/components/combobox";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { useIndentMedicines, useMedicines, useSuppliers } from "../hooks/use-pharmacy";

// Server-searched pick-lists for pharmacy forms. Each one remembers the names of what was chosen,
// so the box still shows it after the search moves on.

interface PickerProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  name?: string;
  invalid?: boolean;
  disabled?: boolean;
  ref?: Ref<HTMLInputElement>;
  // The current value's name when the caller already knows it (a loaded record).
  selectedLabel?: string;
  className?: string;
  "aria-label"?: string;
}

function useRemembered() {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const remember = (options: ComboboxOption[], value: string) => {
    const picked = options.find((o) => o.value === value);
    if (picked && labels[value] !== picked.label) setLabels((l) => ({ ...l, [value]: picked.label }));
  };
  return { labels, remember };
}

function errorOptions(isError: boolean, message: string | undefined, empty: string) {
  return isError ? `Could not load the list: ${message ?? "try again"}.` : empty;
}

// Active medicines from the medicine master, with the stock on hand as the caption.
// `extraOptions` come first: "All medicines" for a filter, or a prescribed medicine not found.
// `includeInactive` also finds medicines no longer sold (for filters over past records).
export function MedicinePicker({
  extraOptions = [],
  includeInactive = false,
  placeholder = "Type a medicine name or code",
  ...props
}: PickerProps & { extraOptions?: ComboboxOption[]; includeInactive?: boolean; placeholder?: string }) {
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const medicines = useMedicines({ page: 1, pageSize: 20, search: term || undefined, isActive: includeInactive ? undefined : true });
  const { labels, remember } = useRemembered();
  const found = medicines.data?.data ?? [];
  const options: ComboboxOption[] = [
    ...extraOptions.filter((o) => !found.some((m) => m.id === o.value)),
    ...found.map((m) => ({
      value: m.id,
      label: m.name,
      caption: [m.code, `${m.quantityOnHand} ${m.unit} in stock`, m.schedule && `Schedule ${m.schedule}`].filter(Boolean).join(" · "),
    })),
  ];
  return (
    <Combobox
      {...props}
      options={options}
      loading={medicines.isPending}
      onSearchChange={setSearch}
      placeholder={placeholder}
      selectedLabel={props.selectedLabel ?? labels[props.value]}
      emptyMessage={errorOptions(medicines.isError, medicines.error?.message, term ? "No medicine matches. Try fewer letters." : "No medicines yet. Add them under Medicines.")}
      onChange={(next) => {
        remember(options, next);
        props.onChange(next);
      }}
    />
  );
}

// For the ward: medicines with stock on hand. `onPick` gets the whole record (for allergy checks).
export function IndentMedicinePicker({
  onPick,
  ...props
}: PickerProps & { onPick?: (medicine: { id: string; name: string; genericName?: string | null; unit: string; quantityOnHand: number }) => void }) {
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const medicines = useIndentMedicines(term);
  const { labels, remember } = useRemembered();
  const found = medicines.data?.data ?? [];
  const options: ComboboxOption[] = found.map((m) => ({
    value: m.id,
    label: `${m.name}${m.strength ? ` ${m.strength}` : ""} (${m.form})`,
    caption: `${m.quantityOnHand} ${m.unit} in stock`,
  }));
  return (
    <Combobox
      {...props}
      options={options}
      loading={medicines.isPending}
      onSearchChange={setSearch}
      placeholder="Type a medicine name or code"
      selectedLabel={props.selectedLabel ?? labels[props.value]}
      emptyMessage={errorOptions(medicines.isError, medicines.error?.message, term ? "No medicine in stock matches. Try fewer letters." : "No medicine is in stock.")}
      onChange={(next) => {
        remember(options, next);
        const picked = found.find((m) => m.id === next);
        if (picked) onPick?.(picked);
        props.onChange(next);
      }}
    />
  );
}

// Active suppliers from the store's list.
export function SupplierPicker(props: PickerProps) {
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const suppliers = useSuppliers(term);
  const { labels, remember } = useRemembered();
  const options: ComboboxOption[] = (suppliers.data?.data ?? []).map((s) => ({ value: s.id, label: s.name }));
  return (
    <Combobox
      {...props}
      options={options}
      loading={suppliers.isPending}
      onSearchChange={setSearch}
      placeholder="Type a supplier name"
      selectedLabel={props.selectedLabel ?? labels[props.value]}
      emptyMessage={errorOptions(suppliers.isError, suppliers.error?.message, term ? "No supplier matches. Try fewer letters." : "No suppliers yet. Add one under Store, Suppliers.")}
      onChange={(next) => {
        remember(options, next);
        props.onChange(next);
      }}
    />
  );
}
