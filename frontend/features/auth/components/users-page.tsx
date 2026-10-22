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
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useRoles, useUsers } from "../hooks/use-auth";
import { roleNames, type User, type UserStatus as Status } from "../types";
import { UserFormDialog } from "./user-form-dialog";
import { UserStatus } from "./user-status";

const PAGE_SIZE = 25;

const STATUS_FILTERS: { value: Status | ""; label: string }[] = [
  { value: "", label: "All accounts" },
  { value: "active", label: "Active" },
  { value: "locked", label: "Locked" },
  { value: "password_pending", label: "Temporary password" },
  { value: "deactivated", label: "Deactivated" },
];

// Every login account. Actions on one account are on its own page (UserDetailPage).
export function UsersPage() {
  const { hospital } = useSessionInfo();
  const canCreate = usePermission("users.create");

  const [search, setSearch] = useState("");
  const [roleId, setRoleId] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const debouncedSearch = useDebouncedValue(search);

  const users = useUsers({ page, pageSize: PAGE_SIZE, search: debouncedSearch || undefined, roleId: roleId || undefined, status: status || undefined });
  const roles = useRoles();

  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const columns: Column<User>[] = [
    {
      key: "name",
      header: "Name",
      cell: (u) => (
        <div>
          <Link href={`/settings/users/${u.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
            {u.fullName}
          </Link>
          <div className="text-caption text-ink-muted">{u.email}</div>
        </div>
      ),
    },
    { key: "roles", header: "Roles", cell: (u) => roleNames(u.roles) },
    { key: "phone", header: "Phone", cell: (u) => <span className="font-mono">{u.phone ? formatPhone(u.phone) : "—"}</span> },
    { key: "status", header: "Status", cell: (u) => <UserStatus user={u} /> },
    {
      key: "lastLogin",
      header: "Last login",
      cell: (u) => (u.lastLoginAt ? <span className="font-mono text-label">{formatDateTime(u.lastLoginAt, hospital.timezone)}</span> : <span className="text-ink-muted">Never</span>),
    },
  ];

  return (
    <>
      <PageHeader
        title="Users"
        description="Every login account and what it can do"
        actions={
          canCreate && (
            <Button onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden /> Add user
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput label="Search users" placeholder="Search by name, email or phone" value={search} onChange={filter(setSearch)} />
        <Select aria-label="Filter by role" className="max-w-48" value={roleId} onChange={(e) => filter(setRoleId)(e.target.value)}>
          <option value="">All roles</option>
          {roles.data?.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by status" className="max-w-52" value={status} onChange={(e) => filter(setStatus)(e.target.value as Status | "")}>
          {STATUS_FILTERS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>

      {users.isError && <Alert tone="critical" title="Users could not load">{users.error.message}</Alert>}
      <DataTable caption="Users" columns={columns} rows={users.data?.data} rowKey={(u) => u.id} loading={users.isPending} emptyMessage="No users match these filters." />
      {users.data && <Pagination {...users.data.meta} onPageChange={setPage} />}

      {canCreate && <UserFormDialog user={null} open={adding} onClose={() => setAdding(false)} />}
    </>
  );
}
