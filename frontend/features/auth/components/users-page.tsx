"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useRoles, useUsers } from "../hooks/use-auth";
import { roleNames, type User, type UserStatus as Status } from "../types";
import { UserFormDialog } from "./user-form-dialog";
import { UserStatus } from "./user-status";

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
  const [adding, setAdding] = useState(false);
  const list = useListState({ filters: { roleId: "", status: "" } });
  const users = useUsers({ ...list.query, roleId: list.filters.roleId || undefined, status: (list.filters.status as Status) || undefined });
  const roles = useRoles();

  const columns: Column<User>[] = [
    {
      key: "name",
      header: "Name",
      sortKey: "fullName",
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
      sortKey: "lastLoginAt",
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
      <DataTable
        caption="Users"
        columns={columns}
        rows={users.data?.data}
        rowKey={(u) => u.id}
        rowHref={(u) => `/settings/users/${u.id}`}
        loading={users.isPending}
        busy={users.isPlaceholderData}
        error={users.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={users.data && { ...users.data.meta, onPageChange: list.setPage }}
        emptyMessage="No users match these filters."
        toolbar={
          <>
            <SearchInput label="Search users" placeholder="Search by name, email or phone" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by role" className="max-w-48" value={list.filters.roleId} onChange={(e) => list.setFilter("roleId", e.target.value)}>
              <option value="">All roles</option>
              {roles.data?.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
            <Select aria-label="Filter by status" className="max-w-52" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              {STATUS_FILTERS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </>
        }
      />
      {canCreate && <UserFormDialog user={null} open={adding} onClose={() => setAdding(false)} />}
    </>
  );
}
