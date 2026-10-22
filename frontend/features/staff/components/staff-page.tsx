"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatPhone } from "@/shared/lib/format";
import { useStaffList } from "../hooks/use-staff";
import { STAFF_TYPE_LABELS, STAFF_TYPES, type StaffMember, type StaffType } from "../types";
import { StaffFormDialog } from "./staff-form-dialog";

export function StaffPage() {
  const canManage = usePermission("staff.manage");
  const [search, setSearch] = useState("");
  const [staffType, setStaffType] = useState<StaffType | "">("");
  const [status, setStatus] = useState<"true" | "false" | "">("true");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const debounced = useDebouncedValue(search.trim());
  const staff = useStaffList({
    page,
    pageSize: 25,
    search: debounced || undefined,
    staffType: staffType || undefined,
    isActive: status === "" ? undefined : status === "true",
  });

  const columns: Column<StaffMember>[] = [
    {
      key: "name",
      header: "Name",
      cell: (s) => (
        <div>
          <Link href={`/staff/${s.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
            {s.fullName}
          </Link>
          {s.staffCode && <div className="font-mono text-caption text-ink-muted">{s.staffCode}</div>}
        </div>
      ),
    },
    { key: "type", header: "Type", cell: (s) => STAFF_TYPE_LABELS[s.staffType] },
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
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          label="Search staff"
          placeholder="Name, employee number, specialty or phone"
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
        />
        <Select
          aria-label="Filter by type"
          className="max-w-48"
          value={staffType}
          onChange={(e) => {
            setStaffType(e.target.value as StaffType | "");
            setPage(1);
          }}
        >
          <option value="">All types</option>
          {STAFF_TYPES.map((t) => (
            <option key={t} value={t}>
              {STAFF_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          className="max-w-40"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as typeof status);
            setPage(1);
          }}
        >
          <option value="true">Active</option>
          <option value="false">Inactive</option>
          <option value="">All</option>
        </Select>
      </div>
      {staff.isError && <Alert tone="critical" title="Staff could not load">{staff.error.message}</Alert>}
      <DataTable
        caption="Staff"
        columns={columns}
        rows={staff.data?.data}
        rowKey={(s) => s.id}
        loading={staff.isPending}
        emptyMessage={debounced || staffType ? "No staff match these filters." : "No staff added yet."}
      />
      {staff.data && <Pagination {...staff.data.meta} onPageChange={setPage} />}
      {canManage && <StaffFormDialog staff={null} open={adding} onClose={() => setAdding(false)} />}
    </>
  );
}
