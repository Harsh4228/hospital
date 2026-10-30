import {
  Boxes,
  Building2,
  CalendarPlus,
  CalendarClock,
  ClipboardList,
  FilePlus2,
  Hash,
  Home,
  Layers,
  LayoutGrid,
  ListOrdered,
  PackageCheck,
  Percent,
  Receipt,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  Truck,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  // One line on the home page saying what staff do there.
  description: string;
  // Shown only to roles with this permission. Omit for everyone.
  permission?: string;
}

export interface NavGroup {
  // Heading above the links; omit for the top group (Home).
  label?: string;
  items: NavItem[];
}

// Sidebar groups, by what staff are doing: Home on its own at the top, then patients, the
// people who work here and their access, and the hospital's setup. Each module adds its links
// to the group it belongs to as it is built (OPD and billing will join "Patients" or a new
// "Today" group). The home page's "Go to" list uses the same groups and descriptions.
export const NAVIGATION: NavGroup[] = [
  {
    items: [{ href: "/dashboard", label: "Home", icon: Home, description: "Today at a glance" }],
  },
  {
    label: "Patients",
    items: [
      { href: "/patients", label: "Patients", icon: UsersRound, description: "Find a patient, see history, vitals and documents", permission: "patients.read" },
      { href: "/patients/new", label: "Register patient", icon: UserPlus, description: "Give a new patient an MRN and card", permission: "patients.create" },
      { href: "/appointments", label: "Today's queue", icon: ListOrdered, description: "Appointments and walk-ins in token order, check in and call in", permission: "appointments.read" },
      { href: "/appointments/new", label: "Book appointment", icon: CalendarPlus, description: "A time with a doctor, or a walk-in for today", permission: "appointments.book" },
    ],
  },
  {
    label: "Billing",
    items: [
      { href: "/billing", label: "Bills", icon: Receipt, description: "Patient bills, what is paid and what is due", permission: "billing.read" },
      { href: "/billing/new", label: "New bill", icon: FilePlus2, description: "Bill a patient for services from the service master", permission: "billing.bills.create" },
      { href: "/billing/payments", label: "Receipts", icon: Wallet, description: "Payments, deposits, refunds and the day's collection", permission: "billing.read" },
    ],
  },
  {
    label: "Store",
    items: [
      { href: "/inventory", label: "Store overview", icon: LayoutGrid, description: "Stock value, what to order and what is expiring", permission: "inventory.read" },
      { href: "/inventory/items", label: "Items", icon: Boxes, description: "Store items, stock levels and low-stock warnings", permission: "inventory.read" },
      { href: "/inventory/batches", label: "Batches", icon: CalendarClock, description: "Every batch in stock, by expiry and location", permission: "inventory.read" },
      { href: "/inventory/indents", label: "Indents", icon: ClipboardList, description: "Department requests, and issuing from the store", permission: "inventory.read" },
      { href: "/inventory/purchases", label: "Goods received", icon: PackageCheck, description: "Deliveries taken into stock", permission: "inventory.read" },
      { href: "/inventory/suppliers", label: "Suppliers", icon: Truck, description: "Who the store buys from", permission: "inventory.read" },
      { href: "/inventory/locations", label: "Locations", icon: Warehouse, description: "Rooms, racks and shelves where stock is kept", permission: "inventory.read" },
    ],
  },
  {
    label: "Staff and access",
    items: [
      { href: "/staff", label: "Staff", icon: Stethoscope, description: "Doctors, nurses, schedules, fees and leave", permission: "staff.read" },
      { href: "/settings/users", label: "Users", icon: Users, description: "Logins, roles and sessions", permission: "users.read" },
      { href: "/settings/roles", label: "Roles", icon: ShieldCheck, description: "What each role can see and do", permission: "roles.read" },
      { href: "/settings/audit-log", label: "Audit log", icon: ScrollText, description: "Who did what, and when", permission: "audit.read" },
    ],
  },
  {
    label: "Hospital setup",
    items: [
      { href: "/settings/hospital", label: "Hospital profile", icon: Building2, description: "Name, address and registration details on prints" },
      { href: "/settings/departments", label: "Departments", icon: Layers, description: "Clinical and support departments", permission: "settings.read" },
      { href: "/settings/services", label: "Services and prices", icon: ReceiptText, description: "What the hospital charges for, and how much", permission: "settings.read" },
      { href: "/settings/taxes", label: "Taxes", icon: Percent, description: "GST and other rates on bills", permission: "settings.read" },
      { href: "/settings/id-formats", label: "ID formats", icon: Hash, description: "How MRNs and bill numbers are made", permission: "settings.read" },
    ],
  },
];
