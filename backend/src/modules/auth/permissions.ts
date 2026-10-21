// The permission catalog. Each module adds its permissions here as it is built.
// The seed syncs this list into auth_permission and gives the default roles their bundles.
export const PERMISSIONS = {
  'users.read': { module: 'auth', description: 'View staff login accounts' },
  'users.create': { module: 'auth', description: 'Create staff login accounts' },
  'users.update': { module: 'auth', description: 'Edit staff login accounts and change their role' },
  'users.deactivate': { module: 'auth', description: 'Deactivate and reactivate staff login accounts' },
  'users.reset_password': { module: 'auth', description: "Set a temporary password for another user" },
  'roles.read': { module: 'auth', description: 'View roles and their permissions' },
  'roles.update': { module: 'auth', description: 'Change which permissions a role has' },
  'settings.read': { module: 'settings', description: 'View master data: departments, services, taxes, ID formats' },
  'settings.hospital.update': { module: 'settings', description: 'Edit the hospital profile' },
  'settings.masters.manage': { module: 'settings', description: 'Create and edit departments, services, taxes and ID formats' },
  'audit.read': { module: 'audit', description: 'View the audit log' },
} as const satisfies Record<string, { module: string; description: string }>;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function isPermission(value: string): value is Permission {
  return Object.hasOwn(PERMISSIONS, value);
}

// Default roles from docs/features.md. Admin always has every permission and cannot be edited.
export const DEFAULT_ROLES: ReadonlyArray<{
  key: string;
  name: string;
  description: string;
  isSystem?: boolean;
  permissions: readonly Permission[];
}> = [
  { key: 'admin', name: 'Admin', description: 'Full access, including users, roles and settings.', isSystem: true, permissions: ALL_PERMISSIONS },
  { key: 'doctor', name: 'Doctor', description: 'Consultations, prescriptions, orders, rounds.', permissions: ['settings.read'] },
  { key: 'nurse', name: 'Nurse', description: 'Vitals, nursing notes, medication charts.', permissions: ['settings.read'] },
  { key: 'front_desk', name: 'Front desk', description: 'Registration, appointments, admissions.', permissions: ['settings.read'] },
  { key: 'billing', name: 'Billing', description: 'Bills, payments, deposits, refunds.', permissions: ['settings.read'] },
  { key: 'pharmacist', name: 'Pharmacist', description: 'Medicine stock, dispensing, counter sales.', permissions: ['settings.read'] },
  { key: 'lab', name: 'Lab', description: 'Samples, results, reports.', permissions: ['settings.read'] },
  { key: 'store', name: 'Store', description: 'Central store stock, indents, purchases.', permissions: ['settings.read'] },
  { key: 'management', name: 'Management', description: 'Reports, dashboards and the audit log.', permissions: ['settings.read', 'users.read', 'roles.read', 'audit.read'] },
];
