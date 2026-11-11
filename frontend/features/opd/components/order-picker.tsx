"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useServices } from "@/features/settings";
import { Button } from "@/shared/components/button";
import { SearchInput } from "@/shared/components/search-input";
import { Select } from "@/shared/components/field";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import type { OrderRowInput } from "../schemas/opd-schemas";

const ORDERABLE_CATEGORIES = [
  { value: "", label: "All lab tests & imaging" },
  { value: "LAB_TEST", label: "Lab tests only" },
  { value: "IMAGING", label: "Imaging & scans only" },
] as const;

export function OrderPicker({
  onPick,
  existingServiceIds,
}: {
  onPick: (order: OrderRowInput) => void;
  existingServiceIds: Set<string>;
}) {
  const { hospital } = useSessionInfo();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"LAB_TEST" | "IMAGING" | "">("");
  const term = useDebouncedValue(search.trim());

  const services = useServices({
    page: 1,
    pageSize: 8,
    search: term || undefined,
    category: category || undefined,
    isActive: true,
  });

  // Filter to ORDERABLE (LAB_TEST or IMAGING) in case no category is selected
  const rows = (services.data?.data ?? []).filter(
    (s) => s.category === "LAB_TEST" || s.category === "IMAGING",
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <SearchInput
            label="Find test or scan"
            placeholder="Search test name or code"
            value={search}
            onChange={setSearch}
          />
        </div>
        <Select
          id="order-category-filter"
          value={category}
          onChange={(e) => setCategory(e.target.value as "LAB_TEST" | "IMAGING" | "")}
          className="w-48 text-label"
          aria-label="Filter order category"
        >
          {ORDERABLE_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      </div>

      {term && (
        <ul
          aria-label="Tests and scans found"
          className="flex flex-col divide-y divide-border rounded-sm border border-border bg-surface"
        >
          {rows.length === 0 && !services.isPending && (
            <li className="px-3 py-2 text-ink-muted text-label">
              No matching lab tests or imaging found in the service master.
            </li>
          )}
          {rows.map((s) => {
            const alreadyAdded = existingServiceIds.has(s.id);
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-surface-sunken">
                <div className="flex flex-col">
                  <span className="font-medium text-body">
                    {s.name} <span className="font-mono text-caption text-ink-muted">({s.code})</span>
                  </span>
                  <span className="text-caption text-ink-muted">
                    {s.category === "LAB_TEST" ? "Lab Test" : "Imaging"} · {formatMoney(s.priceMinor, hospital.currency)}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant={alreadyAdded ? "ghost" : "secondary"}
                  disabled={alreadyAdded}
                  onClick={() => {
                    onPick({
                      serviceId: s.id,
                      code: s.code,
                      name: s.name,
                      category: s.category,
                      note: "",
                    });
                    setSearch("");
                  }}
                >
                  <Plus size={14} aria-hidden /> {alreadyAdded ? "Added" : "Add"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

