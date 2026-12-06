"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Checkbox, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMe, usePermissionCatalog, useRoles, useUpdateRolePermissions } from "../hooks/use-auth";
import type { PermissionInfo, Role } from "../types";

const MODULE_NAMES: Record<string, string> = {
  auth: "Users and roles",
  settings: "Settings and master data",
  audit: "Audit log",
  patients: "Patients",
  staff: "Staff",
  inventory: "Store and inventory",
  appointments: "Appointments",
  notifications: "Patient messages",
  frontdesk: "Front desk",
  portal: "Patient portal",
  opd: "OPD",
  billing: "Billing",
  lab: "Lab",
  radiology: "Radiology",
  bloodbank: "Blood bank",
  pharmacy: "Pharmacy",
  beds: "Wards and beds",
  ipd: "IPD (inpatients)",
  emergency: "Emergency",
  nursing: "Nursing",
  icu: "ICU",
  ot: "Operation theatre",
  cssd: "CSSD",
  reports: "Reports",
  emr: "Clinical record (EMR)",
  mis: "MIS dashboards",
  ai: "AI helpers",
  specialty: "Specialty clinics",
  accounts: "Accounts",
  insurance: "Insurance and TPA",
  diet: "Diet and kitchen",
  housekeeping: "Housekeeping",
  assets: "Equipment and assets",
  ambulance: "Ambulance",
  mortuary: "Mortuary",
  crm: "Patient relations (CRM)",
  quality: "Quality (NABH)",
  hr: "HR and payroll",
  sysadmin: "System admin",
};

const moduleName = (module: string) => MODULE_NAMES[module] ?? module;

function groupByModule(catalog: PermissionInfo[]) {
  const groups = new Map<string, PermissionInfo[]>();
  for (const permission of catalog) groups.set(permission.module, [...(groups.get(permission.module) ?? []), permission]);
  return [...groups.entries()];
}

function sameSet(a: ReadonlySet<string>, b: readonly string[]) {
  return a.size === b.length && b.every((key) => a.has(key));
}

interface EditorProps {
  role: Role;
  roles: Role[];
  catalog: PermissionInfo[];
  canEdit: boolean;
  ownRole: boolean;
}

function RoleEditor({ role, roles, catalog, canEdit, ownRole }: EditorProps) {
  const update = useUpdateRolePermissions();
  const [selected, setSelected] = useState(() => new Set(role.permissions));
  const [search, setSearch] = useState("");
  const [onlyGranted, setOnlyGranted] = useState(false);
  const mine = useSessionInfo().permissions;
  const readOnly = role.isSystem || !canEdit || ownRole;
  // The API refuses to add a permission the editor does not have; removing is always allowed.
  const canAdd = (key: string) => mine.has(key) || role.permissions.includes(key);
  const lacking = !readOnly && catalog.some((p) => !canAdd(p.key));
  const dirty = !sameSet(selected, role.permissions);
  const added = [...selected].filter((key) => !role.permissions.includes(key)).length;
  const removed = role.permissions.filter((key) => !selected.has(key)).length;
  const granted = (key: string) => role.isSystem || selected.has(key);

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groupByModule(catalog)
      .map(([module, permissions]) => {
        const moduleHit = term !== "" && moduleName(module).toLowerCase().includes(term);
        const shown = permissions.filter(
          (p) =>
            (!term || moduleHit || p.description.toLowerCase().includes(term) || p.key.includes(term)) &&
            (!onlyGranted || role.isSystem || selected.has(p.key)),
        );
        return { module, permissions, shown };
      })
      .filter((g) => g.shown.length > 0);
  }, [catalog, search, onlyGranted, selected, role.isSystem]);

  const setMany = (keys: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (on && canAdd(key)) next.add(key);
        if (!on) next.delete(key);
      }
      return next;
    });

  const toggle = (key: string) => setMany([key], !selected.has(key));

  const copyFrom = (id: string) => {
    const source = roles.find((r) => r.id === id);
    if (!source) return;
    const keys = source.isSystem ? catalog.map((p) => p.key) : source.permissions;
    setSelected(new Set(keys.filter(canAdd)));
  };

  const save = () =>
    update.mutate(
      { id: role.id, permissions: [...selected], version: role.version },
      { onSuccess: () => toast(`${role.name}: permissions saved`) },
    );

  return (
    <section aria-labelledby="role-title" className="flex min-w-0 flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="role-title" className="text-section-title">
          {role.name}
        </h2>
        <span className="text-label text-ink-muted">
          <span className="font-mono">{role.isSystem ? catalog.length : selected.size}</span> of <span className="font-mono">{catalog.length}</span> permissions
          {" · "}
          <span className="font-mono">{role.activeUserCount}</span> active {role.activeUserCount === 1 ? "user" : "users"}
        </span>
      </div>
      {role.description && <p className="text-ink-muted">{role.description}</p>}
      {role.isSystem && <Alert tone="info" title={`${role.name} always has every permission`}>This keeps at least one role that can manage the system.</Alert>}
      {ownRole && !role.isSystem && <Alert tone="info" title="This is your own role">Someone else, such as the System admin, has to change its permissions, so you cannot lock yourself out.</Alert>}
      {!canEdit && !role.isSystem && <Alert tone="info" title="View only">You can see this role but not change it.</Alert>}
      {update.error && <Alert tone="critical" title="Not saved">{update.error instanceof ApiError ? update.error.message : "Try again."}</Alert>}

      <div className="flex flex-wrap items-end gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search permissions</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search permissions or modules" className="pl-9" />
        </label>
        <Checkbox id="only-granted" checked={onlyGranted} onChange={(e) => setOnlyGranted(e.target.checked)} label="Show only granted" />
        {!readOnly && (
          <label className="flex flex-col gap-1 text-label text-ink-muted">
            Copy from role
            <select
              className="h-10 rounded-sm border border-border-strong bg-surface px-3 text-body text-ink"
              value=""
              onChange={(e) => copyFrom(e.target.value)}
            >
              <option value="">Choose a role…</option>
              {roles
                .filter((r) => r.id !== role.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>

      {lacking && <p className="text-caption text-ink-muted">You can only add permissions that you have yourself. Those are greyed out.</p>}

      {groups.length === 0 && <p className="text-ink-muted">No permissions match.</p>}

      <div className="flex flex-col gap-3">
        {groups.map(({ module, permissions, shown }) => {
          const on = permissions.filter((p) => granted(p.key)).length;
          const all = on === permissions.length;
          const addable = permissions.some((p) => canAdd(p.key));
          return (
            <fieldset key={module} className="rounded-sm border border-border p-3 sm:p-4">
              <legend className="px-1 text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{moduleName(module)}</legend>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <StatusPill tone={on === 0 ? "neutral" : all ? "success" : "primary"}>
                  {on === 0 ? "No access" : all ? "Full access" : `${on} of ${permissions.length}`}
                </StatusPill>
                {!readOnly && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" disabled={all || !addable} onClick={() => setMany(permissions.map((p) => p.key), true)}>
                      Select all
                    </Button>
                    <Button size="sm" variant="ghost" disabled={on === 0} onClick={() => setMany(permissions.map((p) => p.key), false)}>
                      Clear
                    </Button>
                  </div>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {shown.map((permission) => (
                  <Checkbox
                    key={permission.key}
                    id={`perm-${permission.key}`}
                    checked={granted(permission.key)}
                    disabled={readOnly || (!selected.has(permission.key) && !canAdd(permission.key))}
                    onChange={() => toggle(permission.key)}
                    label={permission.description}
                    description={permission.key}
                  />
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>

      {!readOnly && (
        <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center gap-3 border-t border-border bg-surface px-4 py-3 sm:-mx-6 sm:-mb-6 sm:px-6">
          <span className="text-label text-ink-muted" aria-live="polite">
            {dirty ? (
              <>
                <span className="font-mono">{added}</span> to add, <span className="font-mono">{removed}</span> to remove
              </>
            ) : (
              "No unsaved changes"
            )}
          </span>
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" disabled={!dirty || update.isPending} onClick={() => setSelected(new Set(role.permissions))}>
              Undo changes
            </Button>
            <Button disabled={!dirty || update.isPending} onClick={save}>
              {update.isPending ? "Saving…" : "Save permissions"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

export function RolesPage() {
  const roles = useRoles();
  const catalog = usePermissionCatalog();
  const me = useMe();
  const showLoading = useMinimumLoading(roles.isPending || catalog.isPending);
  const canEdit = usePermission("roles.update");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(() => roles.data?.find((r) => r.id === selectedId) ?? roles.data?.[0], [roles.data, selectedId]);
  const ownRoleIds = useMemo(() => new Set(me.data?.user.roles.map((r) => r.id) ?? []), [me.data]);
  const total = catalog.data?.length ?? 0;

  return (
    <>
      <PageHeader title="Roles and permissions" description="Choose what each role can see and do. Changes reach logged-in users within a minute." />
      {(roles.isError || catalog.isError) && <Alert tone="critical" title="Roles could not load">Refresh the page to try again.</Alert>}
      {showLoading || roles.isPending || catalog.isPending ? (
        <ContentSkeleton />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <nav aria-label="Roles" className="flex flex-col gap-0.5 self-start rounded-md border border-border bg-surface p-2 lg:sticky lg:top-4">
            {roles.data?.map((role) => (
              <button
                key={role.id}
                type="button"
                aria-current={role.id === selected?.id ? "true" : undefined}
                onClick={() => setSelectedId(role.id)}
                className={`flex items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-[14px] ${role.id === selected?.id ? "bg-primary-soft font-semibold text-primary" : "hover:bg-surface-sunken"}`}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{role.name}</span>
                  <span className="text-caption font-normal text-ink-muted">
                    <span className="font-mono">{role.isSystem ? total : role.permissions.length}</span> permissions
                    {ownRoleIds.has(role.id) ? " · your role" : ""}
                  </span>
                </span>
                {role.isSystem && <StatusPill tone="neutral">System</StatusPill>}
              </button>
            ))}
          </nav>
          {/* key resets the checkboxes when switching roles or after a save */}
          {selected && catalog.data && roles.data && (
            <RoleEditor
              key={`${selected.id}:${selected.version}`}
              role={selected}
              roles={roles.data}
              catalog={catalog.data}
              canEdit={canEdit}
              ownRole={ownRoleIds.has(selected.id)}
            />
          )}
        </div>
      )}
    </>
  );
}
