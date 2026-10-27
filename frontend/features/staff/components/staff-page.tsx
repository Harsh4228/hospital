"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatPhone } from "@/shared/lib/format";
import { useStaffList } from "../hooks/use-staff";
import { STAFF_TYPE_LABELS, STAFF_TYPES, type StaffMember, type StaffType } from "../types";
import { StaffFormDialog } from "./staff-form-dialog";

export function StaffPage() {
  const canManage = usePermission("staff.manage");
  const [adding, setAdding] = useState(false);
  const list = useListState({ filters: { staffType: "", status: "true" } });
  const { staffType, status } = list.filters;
  const staff = useStaffList({
    ...list.query,
    staffType: (staffType as StaffType) || undefined,
    isActive: status === "" ? undefined : status === "true",
  });

  const columns: Column<StaffMember>[] = [
    {
      key: "name",
      header: "Name",
      sortKey: "fullName",
      cell: (s) => (
        <div>
          <Link href={`/staff/${s.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
            {s.fullName}
          </Link>
          {s.staffCode && <div className="font-mono text-caption text-ink-muted">{s.staffCode}</div>}
        </div>
      ),
    },
    { key: "type", header: "Type", sortKey: "staffType", cell: (s) => STAFF_TYPE_LABELS[s.staffType] },
    { key: "dept", header: "Department", cell: (s) => s.department?.name ?? <span className="text-ink-muted">—</span> },
    { key: "specialty", header: "Specialty", cell: (s) => s.specialty ?? <span className="text-ink-muted">—</span> },
    { key: "phone", header: "Phone", cell: (s) => <span className="font-mono">{s.phone ? formatPhone(s.phone) : "—"}</span> },
    { key: "login", header: "Login", cell: (s) => (s.userId ? <StatusPill tone="primary">Linked</StatusPill> : <StatusPill tone="neutral">None</StatusPill>) },
    { key: "status", header: "Status", cell: (s) => (s.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Inactive</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Staff"
        description="Doctors, nurses and other staff"
        actions={
          canManage && (
            <Button onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden /> Add staff member
            </Button>
          )
        }
      />
      <DataTable
        caption="Staff"
        columns={columns}
        rows={staff.data?.data}
        rowKey={(s) => s.id}
        rowHref={(s) => `/staff/${s.id}`}
        loading={staff.isPending}
        busy={staff.isPlaceholderData}
        error={staff.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={staff.data && { ...staff.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || staffType ? "No staff match these filters." : "No staff added yet."}
        toolbar={
          <>
            <SearchInput label="Search staff" placeholder="Name, employee number, specialty or phone" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by type" className="max-w-48" value={staffType} onChange={(e) => list.setFilter("staffType", e.target.value)}>
              <option value="">All types</option>
              {STAFF_TYPES.map((t) => (
                <option key={t} value={t}>
                  {STAFF_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
            <Select aria-label="Filter by status" className="max-w-40" value={status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
              <option value="">All</option>
            </Select>
          </>
        }
      />
      {canManage && <StaffFormDialog staff={null} open={adding} onClose={() => setAdding(false)} />}
    </>
  );
}
