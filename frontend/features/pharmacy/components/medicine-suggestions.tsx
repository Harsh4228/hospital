"use client";

import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { useMedicines } from "../hooks/use-pharmacy";

// Names from the medicine list for a free-text medicine field, as a <datalist>: the doctor can
// still type anything, but picking a suggestion writes the name the pharmacy dispenses by.
//
//   <Input list="med-0-list" ... />
//   <MedicineSuggestions id="med-0-list" search={value} />
export function MedicineSuggestions({ id, search }: { id: string; search: string }) {
  const term = useDebouncedValue(search.trim());
  const medicines = useMedicines({ page: 1, pageSize: 10, search: term || undefined, isActive: true });
  return (
    <datalist id={id}>
      {(medicines.data?.data ?? []).map((m) => (
        <option key={m.id} value={m.name}>
          {m.genericName && m.genericName !== m.name ? m.genericName : undefined}
        </option>
      ))}
    </datalist>
  );
}
