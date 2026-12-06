"use client";

import { useState } from "react";
import { useStaffList } from "@/features/staff";
import { Combobox } from "@/shared/components/combobox";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";

// Picks an active staff member, searched on the server.
export function StaffPicker({ id, value, onChange, invalid, selectedLabel }: { id: string; value: string; onChange: (id: string, name: string) => void; invalid?: boolean; selectedLabel?: string }) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  const staff = useStaffList({ page: 1, pageSize: 20, isActive: true, search: debounced || undefined });
  const options = (staff.data?.data ?? []).map((s) => ({ value: s.id, label: s.fullName, caption: s.designation ?? s.staffType }));
  return (
    <Combobox
      id={id}
      value={value}
      invalid={invalid}
      loading={staff.isPending}
      options={options}
      onSearchChange={setSearch}
      selectedLabel={selectedLabel}
      placeholder="Type a name"
      emptyMessage="No staff member matches."
      onChange={(next) => onChange(next, options.find((o) => o.value === next)?.label ?? "")}
    />
  );
}
