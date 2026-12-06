"use client";

import type { SelectHTMLAttributes } from "react";
import { Select } from "@/shared/components/field";
import { useAssignees } from "../hooks/use-crm";

// Staff who may own enquiries or take complaints.
export function AssigneeSelect({ emptyLabel, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { emptyLabel: string }) {
  const assignees = useAssignees();
  return (
    <Select {...props}>
      <option value="">{emptyLabel}</option>
      {children}
      {assignees.data?.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name ?? "Unnamed user"}
        </option>
      ))}
    </Select>
  );
}
