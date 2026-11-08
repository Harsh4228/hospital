// The permission catalog. Each module adds its permissions here as it is built.
// The seed syncs this list into auth_permission and gives the default roles their bundles;
// a permission new to the catalog is also granted to existing roles whose bundle includes it.
export const PERMISSIONS = {
  'users.read': { module: 'auth', description: 'View staff login accounts' },
  'users.create': { module: 'auth', description: 'Create staff login accounts' },
  'users.update': { module: 'auth', description: 'Edit staff login accounts and change their role' },
  'users.deactivate': { module: 'auth', description: 'Deactivate and reactivate staff login accounts' },
  'users.reset_password': { module: 'auth', description: 'Set a temporary password for another user' },
  'users.sessions.manage': { module: 'auth', description: 'See where users are logged in and log them out' },
  'roles.read': { module: 'auth', description: 'View roles and their permissions' },

  'roles.update': { module: 'auth', description: 'Change which permissions a role has' },
  'settings.read': { module: 'settings', description: 'View master data: departments, services, taxes, ID formats' },
  'settings.hospital.update': { module: 'settings', description: 'Edit the hospital profile' },
  'settings.masters.manage': { module: 'settings', description: 'Create and edit departments, services, taxes and ID formats' },

  'audit.read': { module: 'audit', description: 'View the audit log' },

  'patients.read': { module: 'patients', description: 'Search and view patient records, vitals and documents' },
  'patients.create': { module: 'patients', description: 'Register new patients' },
  'patients.update': { module: 'patients', description: 'Edit patient details: name, contact, address, ID proof' },
  'patients.history.update': { module: 'patients', description: 'Record allergies, blood group, chronic conditions and past surgeries' },
  'patients.vitals.record': { module: 'patients', description: 'Record vitals and mark a reading as entered in error' },
  'patients.documents.upload': { module: 'patients', description: 'Upload patient documents' },
  'patients.documents.delete': { module: 'patients', description: 'Remove patient documents uploaded by mistake' },
  'patients.consents.record': { module: 'patients', description: 'Record a consent (signed on screen or a scanned form) and its withdrawal' },
  
  'staff.read': { module: 'staff', description: 'View staff profiles, consultation fees and schedules' },
  'staff.manage': { module: 'staff', description: 'Add and edit staff profiles and consultation fees' },
  'staff.schedules.manage': { module: 'staff', description: 'Set doctor working hours, slots and leave' },

  'inventory.read': { module: 'inventory', description: 'View store items, stock, suppliers, goods received and indents' },
  'inventory.items.manage': { module: 'inventory', description: 'Add, edit and remove store items, reorder levels and storage locations' },
  'inventory.stock.adjust': { module: 'inventory', description: 'Add, remove or correct stock by hand (counts, damage, expiry), with a reason' },
  'inventory.suppliers.manage': { module: 'inventory', description: 'Add and edit suppliers' },
  'inventory.purchases.create': { module: 'inventory', description: 'Record goods received from suppliers into store stock' },
  'inventory.indents.create': { module: 'inventory', description: 'Raise indents for a department, and cancel their own' },
  'inventory.indents.issue': { module: 'inventory', description: 'Issue store stock against indents, and cancel any indent' },

  'appointments.read': { module: 'appointments', description: "View doctors' days, slots, appointments and the queue" },
  'appointments.book': { module: 'appointments', description: 'Book, reschedule and cancel appointments, add walk-ins, check patients in, mark no-shows' },
  'appointments.consult': { module: 'appointments', description: 'Call the next patient in and complete the consultation' },

  'portal.links.manage': { module: 'portal', description: 'Share a link with a patient to see their own bills, receipts and appointments, and switch it off' },

  'opd.visits.list': { module: 'opd', description: 'See the list of OPD visits, without clinical notes' },
  'opd.read': { module: 'opd', description: 'Read consultation notes, prescriptions and orders' },
  'opd.consult': { module: 'opd', description: 'Run a consultation: notes, prescription, orders, finishing the visit' },
  'opd.visits.bill': { module: 'opd', description: 'Make the bill for a finished OPD visit' },

  'billing.read': { module: 'billing', description: "View bills, receipts, patients' accounts and the daily collection" },
  'billing.bills.create': { module: 'billing', description: 'Make bills from the service master, edit drafts, finalise and cancel drafts' },
  'billing.payments.record': { module: 'billing', description: 'Take payments against bills and advance deposits' },
  'billing.refunds.create': { module: 'billing', description: 'Give refunds, against a bill or from the deposit' },
  'billing.discount.approve': { module: 'billing', description: 'Finalise bills that have a discount (recorded as the approver)' },
  'billing.bills.cancel': { module: 'billing', description: 'Cancel a final bill once it is fully refunded' },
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
  {
    key: 'doctor',
    name: 'Doctor',
    description: 'Consultations, prescriptions, orders, rounds.',
    permissions: [
      'settings.read',
      'patients.read',
      'patients.history.update',
      'patients.vitals.record',
      'patients.documents.upload',
      'patients.consents.record',
      'staff.read',
      'appointments.read',
      'appointments.consult',
      'opd.visits.list',
      'opd.read',
      'opd.consult',
    ],
  },
  {
    key: 'nurse',
    name: 'Nurse',
    description: 'Vitals, nursing notes, medication charts.',
    permissions: [
      'settings.read',
      'patients.read',
      'patients.history.update',
      'patients.vitals.record',
      'patients.consents.record',
      'staff.read',
      'inventory.read',
      'inventory.indents.create',
      'appointments.read',
      'opd.visits.list',
      'opd.read',
    ],
  },
  {
    key: 'front_desk',
    name: 'Front desk',
    description: 'Registration, appointments, admissions.',
    permissions: [
      'settings.read',
      'patients.read',
      'patients.create',
      'patients.update',
      'patients.documents.upload',
      'patients.consents.record',
      'staff.read',
      'appointments.read',
      'appointments.book',
      'opd.visits.list',
      'opd.visits.bill',
      'billing.read',
      'billing.bills.create',
      'billing.payments.record',
      'portal.links.manage',
    ],
  },
  {
    key: 'billing',
    name: 'Billing',
    description: 'Bills, payments, deposits, refunds.',
    permissions: ['settings.read', 'patients.read', 'staff.read', 'billing.read', 'billing.bills.create', 'billing.payments.record', 'billing.refunds.create', 'portal.links.manage', 'opd.visits.list', 'opd.visits.bill'],
  },
  { key: 'pharmacist', name: 'Pharmacist', description: 'Medicine stock, dispensing, counter sales.', permissions: ['settings.read', 'patients.read'] },
  { key: 'lab', name: 'Lab', description: 'Samples, results, reports.', permissions: ['settings.read', 'patients.read'] },
  {
    key: 'store',
    name: 'Store',
    description: 'Central store stock, indents, purchases.',
    permissions: [
      'settings.read',
      'inventory.read',
      'inventory.items.manage',
      'inventory.stock.adjust',
      'inventory.suppliers.manage',
      'inventory.purchases.create',
      'inventory.indents.create',
      'inventory.indents.issue',
    ],
  },
  {
    key: 'management',
    name: 'Management',
    description: 'Reports, dashboards and the audit log.',
    permissions: [
      'settings.read',
      'users.read',
      'roles.read',
      'audit.read',
      'staff.read',
      'inventory.read',
      'appointments.read',
      'opd.visits.list',
      'billing.read',
      'billing.refunds.create',
      'billing.discount.approve',
      'billing.bills.cancel',
    ],
  },
];
