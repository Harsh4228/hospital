"use client";

import { useMemo, useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Checkbox } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePermissionCatalog, useRoles, useUpdateRolePermissions } from "../hooks/use-auth";
import type { PermissionInfo, Role } from "../types";

const MODULE_NAMES: Record<string, string> = {
  auth: "Users and roles",
  settings: "Settings and master data",
  audit: "Audit",
};

function groupByModule(catalog: PermissionInfo[]) {
  const groups = new Map<string, PermissionInfo[]>();
  for (const permission of catalog) groups.set(permission.module, [...(groups.get(permission.module) ?? []), permission]);
  return [...groups.entries()];
}

function RoleEditor({ role, catalog, canEdit }: { role: Role; catalog: PermissionInfo[]; canEdit: boolean }) {
  const update = useUpdateRolePermissions();
  const [selected, setSelected] = useState(() => new Set(role.permissions));
  const [saved, setSaved] = useState(false);
  const mine = useSessionInfo().permissions;
  const readOnly = role.isSystem || !canEdit;
  // The API refuses to add a permission the editor does not have; removing is always allowed.
  const canAdd = (key: string) => mine.has(key) || role.permissions.includes(key);
  const lacking = !readOnly && catalog.some((p) => !canAdd(p.key));
  const dirty = selected.size !== role.permissions.length || role.permissions.some((p) => !selected.has(p));

  const toggle = (key: string) => {
    setSaved(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section aria-labelledby="role-title" className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="role-title" className="text-section-title">
          {role.name}
        </h2>
        <span className="text-label text-ink-muted">
          <span className="font-mono">{role.activeUserCount}</span> active {role.activeUserCount === 1 ? "user" : "users"}
        </span>
      </div>
      {role.description && <p className="text-ink-muted">{role.description}</p>}
      {role.isSystem && <Alert tone="info" title={`${role.name} always has every permission`}>This keeps at least one role that can manage the system.</Alert>}
      {update.error && <Alert tone="critical" title="Not saved">{update.error instanceof ApiError ? update.error.message : "Try again."}</Alert>}
      {saved && !dirty && <Alert tone="success" title="Permissions saved">Users with this role get the change within a minute.</Alert>}

      {lacking && <p className="text-caption text-ink-muted">You can only add permissions that you have yourself.</p>}

      {groupByModule(catalog).map(([module, permissions]) => (
        <fieldset key={module} className="flex flex-col gap-3">
          <legend className="mb-1 text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{MODULE_NAMES[module] ?? module}</legend>
          {permissions.map((permission) => (
            <Checkbox
              key={permission.key}
              id={`perm-${permission.key}`}
              checked={role.isSystem || selected.has(permission.key)}
              disabled={readOnly || !canAdd(permission.key)}
              onChange={() => toggle(permission.key)}
              label={permission.description}
              description={permission.key}
            />
          ))}
        </fieldset>
      ))}

      {!readOnly && (
        <div className="flex gap-2">
          <Button
            disabled={!dirty || update.isPending}
            onClick={() => update.mutate({ id: role.id, permissions: [...selected], version: role.version }, { onSuccess: () => setSaved(true) })}
          >
            {update.isPending ? "Saving…" : "Save permissions"}
          </Button>
          <Button variant="secondary" disabled={!dirty} onClick={() => setSelected(new Set(role.permissions))}>
            Undo changes
          </Button>
        </div>
      )}
    </section>
  );
}

export function RolesPage() {
  const roles = useRoles();
  const catalog = usePermissionCatalog();
  const showLoading = useMinimumLoading(roles.isPending || catalog.isPending);
  const canEdit = usePermission("roles.update");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(() => roles.data?.find((r) => r.id === selectedId) ?? roles.data?.[0], [roles.data, selectedId]);

  return (
    <>
      <PageHeader title="Roles and permissions" description="What each role can see and do" />
      {(roles.isError || catalog.isError) && <Alert tone="critical" title="Roles could not load">Refresh the page to try again.</Alert>}
      {showLoading || roles.isPending || catalog.isPending ? (
        <ContentSkeleton />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <nav aria-label="Roles" className="flex flex-col gap-0.5 self-start rounded-md border border-border bg-surface p-2">
            {roles.data?.map((role) => (
              <button
                key={role.id}
                type="button"
                aria-current={role.id === selected?.id ? "true" : undefined}
                onClick={() => setSelectedId(role.id)}
                className={`flex items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-[14px] ${role.id === selected?.id ? "bg-primary-soft font-semibold text-primary" : "hover:bg-surface-sunken"}`}
              >
                {role.name}
                {role.isSystem && <StatusPill tone="neutral">System</StatusPill>}
              </button>
            ))}
          </nav>
          {/* key resets the checkboxes when switching roles or after a save */}
          {selected && catalog.data && <RoleEditor key={`${selected.id}:${selected.permissions.join()}`} role={selected} catalog={catalog.data} canEdit={canEdit} />}
        </div>
      )}
    </>
  );
}
