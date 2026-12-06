import {
  BarChart3,
  Bed,
  Boxes,
  BadgeCheck,
  Briefcase,
  Building2,
  ConciergeBell,
  MessageSquareText,
  MonitorPlay,
  Tags,
  CalendarPlus,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Copy,
  Droplet,
  FilePlus2,
  FlaskConical,
  Gavel,
  Hash,
  HeartHandshake,
  ClipboardPlus,
  Droplets,
  HeartPulse,
  Home,
  Scissors,
  Wrench,
  Layers,
  LayoutGrid,
  ListOrdered,
  PackageCheck,
  Percent,
  Pill,
  Receipt,
  ReceiptText,
  ScanLine,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Siren,
  Stethoscope,
  Truck,
  Undo2,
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

// Sidebar groups follow the patient's path: Home, front desk, patients (register -> book ->
// queue -> OPD), emergency, inpatient care, then the services that support care (lab,
// pharmacy), money (billing, store), reports, and last the admin groups (staff and access,
// hospital setup). Within a group: daily work first, setup and master lists last.
// The home page's "Go to" list uses the same groups and descriptions.
export const NAVIGATION: NavGroup[] = [
  {
    items: [{ href: "/dashboard", label: "Home", icon: Home, description: "Today at a glance" }],
  },
  {
    label: "Front desk",
    items: [
      { href: "/frontdesk", label: "Enquiry desk", icon: ConciergeBell, description: "Free beds, doctors on duty and where an admitted patient is", permission: "frontdesk.enquiry.read" },
      { href: "/frontdesk/visitors", label: "Visitor passes", icon: BadgeCheck, description: "Passes for visitors and attendants of admitted patients", permission: "frontdesk.visitors.manage" },
      { href: "/messages", label: "Patient messages", icon: MessageSquareText, description: "SMS and WhatsApp sent to patients, and what was not sent", permission: "notifications.outbound.read" },
      { href: "/queue-display", label: "Waiting-room screen", icon: MonitorPlay, description: "Token numbers for the TV in the waiting area", permission: "appointments.queue.display" },
    ],
  },
  {
    label: "Patients",
    items: [
      { href: "/patients", label: "Patients", icon: UsersRound, description: "Find a patient, see history, vitals and documents", permission: "patients.read" },
      { href: "/patients/new", label: "Register patient", icon: UserPlus, description: "Give a new patient an MRN and card", permission: "patients.create" },
      { href: "/appointments/new", label: "Book a visit", icon: CalendarPlus, description: "A time with a doctor, or a walk-in for today", permission: "appointments.book" },
      { href: "/appointments", label: "Today's queue", icon: ListOrdered, description: "Appointments and walk-ins in token order, check in and call in", permission: "appointments.read" },
      { href: "/opd", label: "OPD visits", icon: ClipboardCheck, description: "Consultations, prescriptions, orders and bills", permission: "opd.visits.list" },
      { href: "/patients/duplicates", label: "Duplicate records", icon: Copy, description: "Records that may be the same person, and merging them", permission: "patients.merge" },
    ],
  },
  {
    label: "Emergency",
    items: [
      { href: "/emergency", label: "Emergency board", icon: Siren, description: "Who is waiting, by triage level, and who is past target", permission: "emergency.read" },
      { href: "/emergency/new", label: "ER registration", icon: UserPlus, description: "Register an emergency arrival in seconds, even unconscious", permission: "emergency.register" },
      { href: "/emergency/mlc", label: "MLC register", icon: Gavel, description: "Medico-legal cases and police intimations", permission: "emergency.mlc.read" },
    ],
  },
  {
    label: "Inpatient care",
    items: [
      { href: "/ipd", label: "Inpatient worklist", icon: Building2, description: "Active admissions, ward rounds, MAR chart and discharge", permission: "ipd.read" },
      { href: "/beds", label: "Bed board", icon: Bed, description: "Live bed occupancy, ward capacities and cleaning status", permission: "beds.read" },
      { href: "/nursing/tasks", label: "Nurse tasks", icon: ClipboardList, description: "Doses and vitals due this shift, by ward", permission: "nursing.tasks.read" },
      { href: "/nursing/handover", label: "Shift handover", icon: ClipboardPlus, description: "SBAR handover per patient, by ward, and acknowledgement", permission: "nursing.read" },
      { href: "/nursing/intake-output", label: "Intake and output", icon: Droplets, description: "Fluid intake, output and 24-hour balance per patient", permission: "nursing.read" },
      { href: "/icu", label: "ICU charts", icon: HeartPulse, description: "Hourly vitals, ventilator settings and urine output", permission: "icu.read" },
      { href: "/ot", label: "Theatre schedule", icon: Scissors, description: "Surgery bookings, safety checklist and operation notes", permission: "ot.read" },
      { href: "/ot/theatres", label: "OT setup", icon: Wrench, description: "Operation theatres that can be booked", permission: "ot.theatres.manage" },
      { href: "/beds/setup", label: "Ward and bed setup", icon: Layers, description: "Configure wards, rooms, bed units and tariffs", permission: "beds.manage" },
    ],
  },
  {
    label: "Laboratory",
    items: [
      { href: "/lab", label: "Lab worklist", icon: FlaskConical, description: "Specimens, orders, results and verified reports", permission: "lab.read" },
      { href: "/lab/orders/new", label: "Walk-in order", icon: FilePlus2, description: "Order lab tests for walk-in patients", permission: "lab.orders.create" },
      { href: "/lab/tests", label: "Test master", icon: ListOrdered, description: "Catalog of tests, specimens and normal ranges", permission: "lab.tests.manage" },
      { href: "/lab/packages", label: "Lab packages", icon: Boxes, description: "Panels such as a full body checkup, billed at one price", permission: "lab.read" },
    ],
  },
  {
    label: "Radiology",
    items: [
      { href: "/radiology", label: "Imaging worklist", icon: ScanLine, description: "X-ray, CT, MRI and ultrasound from order to released report", permission: "radiology.read" },
      { href: "/radiology/orders/new", label: "Order imaging", icon: FilePlus2, description: "An imaging study for a walk-in or admitted patient", permission: "radiology.orders.create" },
    ],
  },
  {
    label: "Blood bank",
    items: [
      { href: "/bloodbank", label: "Blood stock", icon: Droplet, description: "Bags in stock by group and component, and what is near expiry", permission: "bloodbank.read" },
      { href: "/bloodbank/requests", label: "Blood requests", icon: ClipboardList, description: "Blood asked for patients: cross-match and issue", permission: "bloodbank.read" },
      { href: "/bloodbank/donors", label: "Donors", icon: HeartHandshake, description: "Register donors, check who may give, record donations", permission: "bloodbank.read" },
    ],
  },
  {
    label: "Pharmacy",
    items: [
      { href: "/pharmacy", label: "Pharmacy", icon: LayoutGrid, description: "Today's sales, what to order and what is expiring", permission: "pharmacy.read" },
      { href: "/pharmacy/dispense", label: "Dispense", icon: Pill, description: "Medicines for prescriptions from OPD visits", permission: "pharmacy.dispense" },
      { href: "/pharmacy/indents", label: "Ward indents", icon: ClipboardList, description: "Medicines the wards ask for admitted patients", permission: "pharmacy.indents.read" },
      { href: "/pharmacy/sales", label: "Counter sales", icon: ShoppingCart, description: "Medicine sales with their GST invoices", permission: "pharmacy.read" },
      { href: "/pharmacy/returns", label: "Medicine returns", icon: Undo2, description: "Medicines brought back against a sale, and the refund", permission: "pharmacy.returns.create" },
      { href: "/pharmacy/batches", label: "Medicine batches", icon: CalendarClock, description: "Stock by batch and expiry, first to expire first", permission: "pharmacy.read" },
      { href: "/pharmacy/purchases", label: "Purchases", icon: PackageCheck, description: "Medicines received from suppliers", permission: "pharmacy.read" },
      { href: "/pharmacy/medicines", label: "Medicines", icon: Boxes, description: "The medicine list, prices and GST", permission: "pharmacy.read" },
    ],
  },
  {
    label: "Billing",
    items: [
      { href: "/billing", label: "Bills", icon: Receipt, description: "Patient bills, what is paid and what is due", permission: "billing.read" },
      { href: "/billing/new", label: "New bill", icon: FilePlus2, description: "Bill a patient for services from the service master", permission: "billing.bills.create" },
      { href: "/billing/payments", label: "Receipts", icon: Wallet, description: "Payments, deposits, refunds and the day's collection", permission: "billing.read" },
      { href: "/billing/tariffs", label: "Tariffs", icon: Tags, description: "Rate lists for cash, corporate, insurance and scheme patients", permission: "billing.tariffs.manage" },
      { href: "/billing/corporates", label: "Corporate clients", icon: Briefcase, description: "Companies that pay for their staff, and their credit terms", permission: "billing.corporates.manage" },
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
    label: "Reports",
    items: [
      { href: "/reports", label: "Reports", icon: BarChart3, description: "Daily summary, revenue, beds, pharmacy and dues, with Excel export", permission: "reports.read" },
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
      { href: "/settings/services", label: "Services", icon: ReceiptText, description: "What the hospital charges for, and how much", permission: "settings.read" },
      { href: "/settings/taxes", label: "Taxes", icon: Percent, description: "GST and other rates on bills", permission: "settings.read" },
      { href: "/settings/id-formats", label: "ID formats", icon: Hash, description: "How MRNs and bill numbers are made", permission: "settings.read" },
    ],
  },
];
