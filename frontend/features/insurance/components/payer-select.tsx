"use client";

import type { ComponentProps } from "react";
import { Select } from "@/shared/components/field";
import { usePayers } from "../hooks/use-insurance";
import type { PayerKind } from "../types";

// Active payers of one kind, for policy forms.
export function PayerSelect({ kind, emptyLabel, ...props }: ComponentProps<typeof Select> & { kind: PayerKind; emptyLabel: string }) {
  const payers = usePayers({ page: 1, pageSize: 100, kind });
  return (
    <Select {...props}>
      <option value="">{emptyLabel}</option>
      {payers.data?.data
        .filter((p) => p.isActive)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </Select>
  );
}
