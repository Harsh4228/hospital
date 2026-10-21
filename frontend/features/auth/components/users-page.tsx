"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useRoles, useUpdateUser, useUsers } from "../hooks/use-auth";
import type { User } from "../types";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { UserFormDialog } from "./user-form-dialog";

const PAGE_SIZE = 25;

function UserStatus({ user }: { user: User }) {
  if (!user.isActive) return <StatusPill tone="neutral">Deactivated</StatusPill>;
  if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) return <StatusPill tone="critical">Locked</StatusPill>;
  if (user.mustChangePassword) return <StatusPill tone="warning">Password pending</StatusPill>;
  return <StatusPill tone="success">Active</StatusPill>;
}

export function UsersPage() {
  const { userId, hospital } = useSessionInfo();
  const canCreate = usePermission("users.create");
  const canUpdate = usePermission("users.update");
  const canDeactivate = usePermission("users.deactivate");
  const canResetPassword = usePermission("users.reset_password");

  const [search, setSearch] = useState("");
  const [roleId, setRoleId] = useState("");
  const [status, setStatus] = useState<"" | "true" | "false">("true");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);

  const users = useUsers({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch || undefined,
    roleId: roleId || undefined,
    isActive: status === "" ? undefined : status === "true",
  });
  const roles = useRoles();
  const updateUser = useUpdateUser();

  const [formUser, setFormUser] = useState<User | null | undefined>(undefined);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [toggleUser, setToggleUser] = useState<User | null>(null);

  const resetToFirstPage = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const columns: Column<User>[] = [
    {
      key: "name",
      header: "Name",
      cell: (u) => (
        <div>
          <div className="font-semibold">{u.fullName}</div>
          <div className="text-caption text-ink-muted">{u.email}</div>
        </div>
      ),
    },
    { key: "role", header: "Role", cell: (u) => u.role.name },
    { key: "phone", header: "Phone", cell: (u) => <span className="font-mono">{u.phone ?? "—"}</span> },
    { key: "status", header: "Status", cell: (u) => <UserStatus user={u} /> },
    {
      key: "lastLogin",
      header: "Last login",
      cell: (u) => <span className="font-mono text-label">{formatDateTime(u.lastLoginAt, hospital.timezone)}</span>,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "whitespace-nowrap text-right",
      cell: (u) => (
        <div className="flex justify-end gap-1">
          {canUpdate && (
            <Button variant="ghost" size="sm" onClick={() => setFormUser(u)}>
              Edit
            </Button>
          )}
          {canResetPassword && u.isActive && (
            <Button variant="ghost" size="sm" onClick={() => setResetUser(u)}>
              Reset password
            </Button>
          )}
          {canDeactivate && u.id !== userId && (
            <Button variant="ghost" size="sm" onClick={() => setToggleUser(u)}>
              {u.isActive ? "Deactivate" : "Reactivate"}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const toggleError = updateUser.error instanceof ApiError ? updateUser.error.message : null;

  return (
    <>
      <PageHeader
        title="Users"
        description="Staff login accounts"
        actions={
          canCreate && (
            <Button onClick={() => setFormUser(null)}>
              <Plus size={18} aria-hidden /> Add user
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput label="Search users" placeholder="Search by name, email or phone" value={search} onChange={resetToFirstPage(setSearch)} />
        <Select aria-label="Filter by role" className="max-w-48" value={roleId} onChange={(e) => resetToFirstPage(setRoleId)(e.target.value)}>
          <option value="">All roles</option>
          {roles.data?.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          className="max-w-44"
          value={status}
          onChange={(e) => resetToFirstPage(setStatus)(e.target.value as typeof status)}
        >
          <option value="true">Active</option>
          <option value="false">Deactivated</option>
          <option value="">All</option>
        </Select>
      </div>

      {users.isError && <Alert tone="critical" title="Users could not load">{users.error.message}</Alert>}
      <DataTable caption="Users" columns={columns} rows={users.data?.data} rowKey={(u) => u.id} loading={users.isPending} emptyMessage="No users match these filters." />
      {users.data && <Pagination {...users.data.meta} onPageChange={setPage} />}

      <UserFormDialog user={formUser ?? null} open={formUser !== undefined} onClose={() => setFormUser(undefined)} />
      <ResetPasswordDialog user={resetUser} onClose={() => setResetUser(null)} />
      <Dialog
        open={toggleUser !== null}
        onClose={() => {
          setToggleUser(null);
          updateUser.reset();
        }}
        title={toggleUser?.isActive ? `Deactivate ${toggleUser.fullName}?` : `Reactivate ${toggleUser?.fullName ?? ""}?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setToggleUser(null)}>
              Cancel
            </Button>
            <Button
              variant={toggleUser?.isActive ? "danger" : "primary"}
              disabled={updateUser.isPending}
              onClick={() =>
                toggleUser &&
                updateUser.mutate({ id: toggleUser.id, values: { isActive: !toggleUser.isActive } }, { onSuccess: () => setToggleUser(null) })
              }
            >
              {toggleUser?.isActive ? "Deactivate user" : "Reactivate user"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {toggleError && <Alert tone="critical" title="Not changed">{toggleError}</Alert>}
          <p>
            {toggleUser?.isActive
              ? "They are logged out at once and cannot log in until reactivated. Their records and audit history are kept."
              : "They can log in again with their current password."}
          </p>
        </div>
      </Dialog>
    </>
  );
}
