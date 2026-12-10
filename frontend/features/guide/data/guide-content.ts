// Structured content for the interactive /guide documentation route.
// Every module slug, route, permission rule, role and architectural fact here
// matches the codebase (backend/src/modules/*, frontend/features/*, navigation.ts).

export type ModuleCategory =
  | "Patient care & front office"
  | "Inpatient, nursing & critical care"
  | "Diagnostics"
  | "Pharmacy, store & equipment"
  | "Billing, insurance & accounts"
  | "Operations, HR & patient relations"
  | "Quality, analytics & system";

export interface ScreenShotRef {
  id: string;
  caption: string;
  route: string;
}

export interface ModuleDoc {
  slug: string;
  name: string;
  category: ModuleCategory;
  summary: string;
  whoUsesIt: string[];
  routes: { label: string; href: string }[];
  highlights: string[];
  safetyRule: string;
  screenshots: ScreenShotRef[];
}

export interface WorkflowStep {
  title: string;
  actor: string;
  screenLabel: string;
  href: string;
  detail: string;
}

export interface WorkflowDoc {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  steps: WorkflowStep[];
  screenshots: ScreenShotRef[];
}

export interface RoleDoc {
  name: string;
  key: string;
  summary: string;
  sidebarAreas: string[];
}

export const MODULE_CATEGORIES: ModuleCategory[] = [
  "Patient care & front office",
  "Inpatient, nursing & critical care",
  "Diagnostics",
  "Pharmacy, store & equipment",
  "Billing, insurance & accounts",
  "Operations, HR & patient relations",
  "Quality, analytics & system",
];

export const SYSTEM_PILLARS = [
  { label: "Hospital modules", value: "39", note: "Matched 1:1 across Next.js features and Express schemas" },
  { label: "Default staff roles", value: "23", note: "140+ granular permissions; users can hold multiple roles" },
  { label: "Patient record", value: "1", note: "Single MRN shared from front desk to OT, pharmacy and accounts" },
  { label: "Audit coverage", value: "100%", note: "Append-only log of every record change and patient read" },
];

export const ARCHITECTURE_LAYERS = [
  {
    name: "Next.js 16 Web App (frontend/)",
    detail:
      "App Router with thin route pages, feature-isolated modules (features/*), TanStack Query hooks, React Hook Form + Zod, Design System tokens, Framer Motion + GSAP, and Day / Night-shift themes.",
  },
  {
    name: "Same-Origin /api Proxy",
    detail:
      "The browser only talks to the web app on port 3100. next.config.ts forwards /api/* to the Express API so httpOnly JWT access and rotating refresh cookies stay same-origin with zero CORS token exposure.",
  },
  {
    name: "Express 5 Modular Monolith (backend/)",
    detail:
      "Runs TypeScript natively on Node 24. Strict layer flow: route guard → Zod validation → controller → transactional service → repository. Cross-module side effects use in-process domain events inside the same DB transaction.",
  },
  {
    name: "PostgreSQL + Per-Module Schemas (Prisma 7)",
    detail:
      "Each of the 39 modules owns its own PostgreSQL schema and tables via plain UUID cross-references (no cross-module foreign keys), running under a restricted hospital_app database role with append-only audit logs.",
  },
  {
    name: "OpenAPI Contract Guard",
    detail:
      "frontend/ and backend/ share zero source code. backend/openapi.yaml is the single contract: Swagger UI at /api/docs, contract tests on the API, and generated TypeScript types + contract-check.ts on the frontend.",
  },
];

export const WORKFLOWS: WorkflowDoc[] = [
  {
    id: "opd-flow",
    title: "Outpatient Journey: Registration to Receipt",
    subtitle: "How a clinic or OPD visit flows without re-typing patient details, orders, or prices.",
    badge: "Core OPD",
    steps: [
      {
        title: "Register & deduplicate",
        actor: "Front desk",
        screenLabel: "Register patient",
        href: "/patients/new",
        detail: "Checks phone/name for possible duplicates, issues an MRN inside a transaction, and prints a patient card or wristband.",
      },
      {
        title: "Book slot or walk-in token",
        actor: "Front desk",
        screenLabel: "Book a visit",
        href: "/appointments/new",
        detail: "Respects doctor schedules and leave; double-booking a slot is refused. Live token queue displays on the waiting-room TV.",
      },
      {
        title: "Consultation & orders",
        actor: "Doctor",
        screenLabel: "OPD visits",
        href: "/opd",
        detail: "Sticky PatientBanner always shows allergies. Doctor records complaints, diagnosis, e-prescription, and lab/imaging orders.",
      },
      {
        title: "Automatic downstream handoffs",
        actor: "Domain events",
        screenLabel: "Lab & Pharmacy",
        href: "/lab",
        detail: "Completing the visit locks it and triggers OpdVisitCompleted: lab and radiology orders appear in their worklists automatically.",
      },
      {
        title: "GST billing & collection",
        actor: "Billing",
        screenLabel: "Bills & Receipts",
        href: "/billing",
        detail: "Consultation fee + ordered services build a draft bill; finalising locks prices/taxes and takes cash, card, UPI, cheque or advance.",
      },
    ],
    screenshots: [
      { id: "02b-patient-record", caption: "Patient record with sticky allergy banner, vitals, consents and visit tabs", route: "/patients/[id]" },
      { id: "07-appointments-queue", caption: "Today's OPD queue with token status and doctor filter", route: "/appointments" },
      { id: "09b-opd-visit", caption: "Completed OPD consultation, diagnosis, e-prescription and orders", route: "/opd/visits/[id]" },
      { id: "53b-bill-detail", caption: "Finalised bill with tax breakdown, payer share and receipts", route: "/billing/[id]" },
    ],
  },
  {
    id: "emergency-ipd-flow",
    title: "Emergency, Inpatient Care, ICU & OT to Discharge",
    subtitle: "From rapid casualty triage through ward care, surgery, and clearance.",
    badge: "Acute & IPD",
    steps: [
      {
        title: "Seconds-fast ER registration & triage",
        actor: "Nurse / ER doctor",
        screenLabel: "Emergency board",
        href: "/emergency",
        detail: "Register an unknown or unconscious arrival with age/sex only, assign Manchester Triage (1–5), and log MLC/police intimation if medico-legal.",
      },
      {
        title: "Admit to a bed with deposit",
        actor: "Front desk",
        screenLabel: "Inpatient worklist",
        href: "/ipd",
        detail: "Assigns a free bed respecting gender-locked wards, takes an advance deposit, and notifies the admitting doctor.",
      },
      {
        title: "Ward nursing, ICU & OT",
        actor: "Nurses & Surgeons",
        screenLabel: "Nursing, ICU & OT",
        href: "/nursing/tasks",
        detail: "MAR medication doses, SBAR shift handovers, 24h fluid I/O, hourly ICU flowsheets, OT scheduling with WHO checklist, and CSSD sterile trays.",
      },
      {
        title: "Discharge summary & clearance lock",
        actor: "Doctor & Billing",
        screenLabel: "Bed board",
        href: "/beds",
        detail: "Doctor signs the summary; final bill applies room tariffs and deposit. Unpaid discharge is blocked unless cleared with a recorded reason; bed moves to cleaning.",
      },
    ],
    screenshots: [
      { id: "15-emergency", caption: "Emergency board sorted by triage urgency and target wait times", route: "/emergency" },
      { id: "18b-ipd-admission", caption: "Inpatient stay: rounds, MAR chart, running bill and discharge clearance", route: "/ipd/[id]" },
      { id: "19-beds", caption: "Live bed board showing free, occupied, reserved and cleaning beds", route: "/beds" },
      { id: "25-ot", caption: "Operation theatre schedule, bookings and WHO safety checklist status", route: "/ot" },
    ],
  },
  {
    id: "diagnostics-flow",
    title: "Diagnostics: Laboratory, Radiology & Blood Bank",
    subtitle: "Built-in maker-checker verification and patient safety checks.",
    badge: "Diagnostics",
    steps: [
      {
        title: "Sample collection & barcoding",
        actor: "Lab technician",
        screenLabel: "Lab worklist",
        href: "/lab",
        detail: "Walk-in, OPD and IPD orders arrive in one queue; samples are collected with barcode labels or routed to tracked external labs.",
      },
      {
        title: "Age/sex range flags & dual verification",
        actor: "Tech → Pathologist",
        screenLabel: "Lab order",
        href: "/lab",
        detail: "Values auto-flag L/H/LL/HH against reference ranges. A second person must verify before release; critical results notify the doctor immediately.",
      },
      {
        title: "Radiology & PACS viewer link",
        actor: "Radiologist",
        screenLabel: "Imaging worklist",
        href: "/radiology",
        detail: "Tracks X-ray, CT, MRI and USG reports with two-person verification, post-release addenda, and external PACS viewer link.",
      },
      {
        title: "Component-level blood bank",
        actor: "Blood bank",
        screenLabel: "Blood stock",
        href: "/bloodbank",
        detail: "Screens donor eligibility, tracks each bag per component with expiry, enforces compatible cross-match before issue, and logs transfusion reactions.",
      },
    ],
    screenshots: [
      { id: "32-lab", caption: "Laboratory worklist with specimen status, overdue outsourced filter and verification", route: "/lab" },
      { id: "35-radiology", caption: "Radiology imaging worklist and PACS accession tracking", route: "/radiology" },
      { id: "36-bloodbank", caption: "Blood bank stock by blood group, component and expiry", route: "/bloodbank" },
    ],
  },
  {
    id: "supply-finance-flow",
    title: "Pharmacy, Store, Insurance & Accounts",
    subtitle: "Batch-accurate stock, GST billing, TPA claims, and day-end accounting.",
    badge: "Supply & Money",
    steps: [
      {
        title: "FEFO pharmacy dispensing & allergy guard",
        actor: "Pharmacist",
        screenLabel: "Dispense",
        href: "/pharmacy/dispense",
        detail: "Dispenses first-expiry-first-out, blocks drug allergies until a reason is recorded, suggests generic substitutes, and tracks Schedule H/H1/X/NDPS drugs.",
      },
      {
        title: "Central store PO approval & indents",
        actor: "Store & Management",
        screenLabel: "Store overview",
        href: "/inventory",
        detail: "Departments raise indents; store issues by batch/location. Purchase orders require approval from someone other than the drafter.",
      },
      {
        title: "Tariffs, corporates & TPA insurance",
        actor: "Billing & Insurance",
        screenLabel: "Insurance claims",
        href: "/insurance/claims",
        detail: "Category tariffs, corporate credit limits, TPA pre-authorisations, enhancements, claims settlement and credit notes.",
      },
      {
        title: "Day-end posting & Tally export",
        actor: "Accountant",
        screenLabel: "Day-end posting",
        href: "/accounts/day-end",
        detail: "Posts daily billing & collection summaries into double-entry vouchers, builds trial balances and exports Tally-ready vouchers.",
      },
    ],
    screenshots: [
      { id: "39-pharmacy", caption: "Pharmacy overview: sales, low-stock alerts and expiry horizon", route: "/pharmacy" },
      { id: "46-inventory", caption: "Central store stock value, reorder suggestions and expiring batches", route: "/inventory" },
      { id: "57-insurance-preauths", caption: "TPA pre-authorisations and enhancement tracking", route: "/insurance/preauths" },
      { id: "62-accounts-trial-balance", caption: "Chart of accounts trial balance with Tally export", route: "/accounts/trial-balance" },
    ],
  },
];

export const MODULES: ModuleDoc[] = [
  // 1. Patient care & front office
  {
    slug: "patients",
    name: "Patient Registration & Records",
    category: "Patient care & front office",
    summary: "Central patient master with MRN generation, duplicate checks, vitals, allergies, consents, documents, cards and wristbands.",
    whoUsesIt: ["Front desk", "Doctors", "Nurses", "Admin"],
    routes: [
      { label: "Patients", href: "/patients" },
      { label: "Register patient", href: "/patients/new" },
      { label: "Duplicate records", href: "/patients/duplicates" },
    ],
    highlights: [
      "Unique MRN issued inside a database transaction from configurable ID formats",
      "Sticky PatientBanner across all clinical screens keeps allergies visible",
      "Signed-on-screen or scanned consents, printable patient card and barcode wristband",
      "Safe merge of duplicate patient records that moves rows across every module without hard delete",
    ],
    safetyRule: "ID numbers (Aadhaar/ID proof) are encrypted with a blind index; Aadhaar stores only last 4 digits + keyed hash; clinical records are never hard-deleted.",
    screenshots: [
      { id: "02-patients", caption: "Patient search and directory", route: "/patients" },
      { id: "02b-patient-record", caption: "Patient profile with vitals, allergies, documents and tabs", route: "/patients/[id]" },
      { id: "03-patient-register", caption: "New patient registration with duplicate warning", route: "/patients/new" },
    ],
  },
  {
    slug: "emr",
    name: "Clinical Summary (EMR)",
    category: "Patient care & front office",
    summary: "Unified longitudinal patient summary: active problem list, allergies, vitals trends, visits, lab/imaging results and documents.",
    whoUsesIt: ["Doctors", "Nurses"],
    routes: [{ label: "Clinical summary", href: "/emr" }],
    highlights: [
      "Single-screen clinical context across OPD, IPD, emergency and diagnostics",
      "Problem list supports resolving conditions or marking an entry entered in error",
      "Every clinical summary view writes a patient-linked read entry to the audit log",
    ],
    safetyRule: "Every EMR view is audited with the viewing user ID and patient ID.",
    screenshots: [
      { id: "05-emr", caption: "EMR patient picker and clinical summary access", route: "/emr" },
      { id: "05b-emr-patient", caption: "Longitudinal patient clinical summary and problem list", route: "/emr/[patientId]" },
    ],
  },
  {
    slug: "appointments",
    name: "Appointments & Waiting Queue",
    category: "Patient care & front office",
    summary: "Doctor slot booking, walk-in tokens, live queue check-in/call-next, teleconsultation links and waiting-room TV screen.",
    whoUsesIt: ["Front desk", "Doctors"],
    routes: [
      { label: "Today's queue", href: "/appointments" },
      { label: "Book a visit", href: "/appointments/new" },
      { label: "Waiting-room screen", href: "/queue-display" },
    ],
    highlights: [
      "Prevents double-booking of doctor slots and respects doctor leave schedules",
      "Supports in-person visits and video teleconsultation mode",
      "Privacy-safe TV waiting-room display showing token numbers and first name + last initial only",
    ],
    safetyRule: "Waiting-room display never exposes full patient names or clinical reasons.",
    screenshots: [
      { id: "06-appointments-book", caption: "Doctor slot booking and walk-in registration", route: "/appointments/new" },
      { id: "07-appointments-queue", caption: "Today's queue with check-in and call-next", route: "/appointments" },
      { id: "08-queue-display", caption: "Privacy-safe waiting-room TV queue screen", route: "/queue-display" },
    ],
  },
  {
    slug: "opd",
    name: "Outpatient Consultation (OPD)",
    category: "Patient care & front office",
    summary: "Doctor consultation workbench for complaints, exam findings, diagnosis, e-prescriptions, lab/imaging orders and IPD referral.",
    whoUsesIt: ["Doctors", "Front desk"],
    routes: [{ label: "OPD visits", href: "/opd" }],
    highlights: [
      "Structured e-prescriptions (medicine, dose, frequency, duration) with print view",
      "Completing a visit requires a diagnosis and locks clinical notes",
      "Automatically dispatches lab and radiology orders via domain events",
      "Generates OPD visit bill from consultation fee + ordered services",
    ],
    safetyRule: "Once completed, an OPD visit is locked; lab orders are idempotent even if events retry.",
    screenshots: [
      { id: "09-opd", caption: "OPD consultations worklist", route: "/opd" },
      { id: "09b-opd-visit", caption: "OPD visit record, e-prescription and orders", route: "/opd/visits/[id]" },
    ],
  },
  {
    slug: "frontdesk",
    name: "Front Desk & Visitor Passes",
    category: "Patient care & front office",
    summary: "Hospital enquiry desk (free beds, doctors on duty, admitted patient locations), visitor passes and attendant tracking.",
    whoUsesIt: ["Front desk"],
    routes: [
      { label: "Enquiry desk", href: "/frontdesk" },
      { label: "Visitor passes", href: "/frontdesk/visitors" },
    ],
    highlights: [
      "Live ward/bed location lookup for admitted patients (each enquiry read is audited)",
      "Printable visitor & attendant passes with QR/pass numbers and check-in/check-out tracking",
    ],
    safetyRule: "Enquiry lookups of admitted patients are logged in the audit trail.",
    screenshots: [
      { id: "10-frontdesk", caption: "Enquiry desk: free beds, on-duty doctors and patient locations", route: "/frontdesk" },
      { id: "11-visitors", caption: "Visitor and attendant passes register", route: "/frontdesk/visitors" },
    ],
  },
  {
    slug: "notifications",
    name: "Notifications & Patient Messaging",
    category: "Patient care & front office",
    summary: "In-app clinical alerts (admissions, critical labs, low stock) plus transactional SMS/WhatsApp outbox with resend.",
    whoUsesIt: ["All staff", "Front desk", "Patient relations"],
    routes: [{ label: "Patient messages", href: "/messages" }],
    highlights: [
      "Header bell surfaces real-time alerts for critical lab values and new admissions",
      "Transactional SMS/WhatsApp outbox queues messages inside the caller's DB transaction",
      "Controlled by MESSAGING_PROVIDER switch so dev/staging never accidentally texts real patients",
    ],
    safetyRule: "Outbound messaging stays safely in outbox 'not sent' state until a live provider is enabled.",
    screenshots: [{ id: "12-messages", caption: "Patient SMS and WhatsApp outbox with status and resend", route: "/messages" }],
  },
  {
    slug: "portal",
    name: "Patient Share Links & Family Portal",
    category: "Patient care & front office",
    summary: "Expiring read-only patient links (/my/[token]) for bills and appointments, family link approvals and patient feedback.",
    whoUsesIt: ["Front desk", "Billing", "Patient relations"],
    routes: [
      { label: "Family links", href: "/portal/family-links" },
      { label: "Portal feedback", href: "/portal/feedback" },
    ],
    highlights: [
      "Patients view their own bills, receipts and appointments without needing passwords",
      "Staff approve or revoke family access links and review submitted feedback",
    ],
    safetyRule: "Share tokens expire automatically and can be revoked immediately by staff.",
    screenshots: [
      { id: "13-portal-family-links", caption: "Family link approval queue", route: "/portal/family-links" },
      { id: "14-portal-feedback", caption: "Patient portal ratings and feedback", route: "/portal/feedback" },
    ],
  },

  // 2. Inpatient, nursing & critical care
  {
    slug: "emergency",
    name: "Emergency & Medico-Legal (MLC)",
    category: "Inpatient, nursing & critical care",
    summary: "Rapid ER registration (even unconscious/unknown), 5-level Manchester triage, treatment notes, disposition and MLC register.",
    whoUsesIt: ["Emergency doctors", "Nurses", "Front desk"],
    routes: [
      { label: "Emergency board", href: "/emergency" },
      { label: "ER registration", href: "/emergency/new" },
      { label: "MLC register", href: "/emergency/mlc" },
    ],
    highlights: [
      "Triage chips 1 (Immediate) to 5 (Non-urgent) with live target wait tracking",
      "One-click disposition to admit to IPD, discharge home, or transfer out",
      "Medico-legal case register with FIR tracking and printable police intimation",
    ],
    safetyRule: "MLC flags and emergency notes can only be marked 'entered in error' with a reason, never erased.",
    screenshots: [
      { id: "15-emergency", caption: "Emergency triage board", route: "/emergency" },
      { id: "16-emergency-new", caption: "Rapid emergency registration", route: "/emergency/new" },
      { id: "17-emergency-mlc", caption: "Medico-legal case (MLC) register", route: "/emergency/mlc" },
    ],
  },
  {
    slug: "ipd",
    name: "Inpatient Care (IPD)",
    category: "Inpatient, nursing & critical care",
    summary: "Admissions, ward rounds, medication orders & MAR chart, bed transfers, running bills, discharge summary and clearance.",
    whoUsesIt: ["Doctors", "Nurses", "Front desk", "Billing"],
    routes: [{ label: "Inpatient worklist", href: "/ipd" }],
    highlights: [
      "Running bill accumulates daily room tariffs, ordered services, blood issues and ward indents",
      "Bed transfers atomically release the old bed and occupy the new bed",
      "Signed discharge summary + printable summary page",
    ],
    safetyRule: "Discharge with an unpaid balance returns 422 UNPAID_BALANCE unless a cleared user records an explicit reason.",
    screenshots: [
      { id: "18-ipd", caption: "Active inpatient admissions worklist", route: "/ipd" },
      { id: "18b-ipd-admission", caption: "Admission record with MAR, notes, running bill and discharge", route: "/ipd/[id]" },
    ],
  },
  {
    slug: "beds",
    name: "Wards, Beds & Tariffs",
    category: "Inpatient, nursing & critical care",
    summary: "Visual bed board across wards/rooms with gender rules, room tariffs and cleaning status transitions.",
    whoUsesIt: ["Nurses", "Front desk", "Housekeeping", "Admin"],
    routes: [
      { label: "Bed board", href: "/beds" },
      { label: "Ward and bed setup", href: "/beds/setup" },
    ],
    highlights: [
      "Real-time status: Free, Occupied, Reserved and Cleaning",
      "Enforces single-gender ward rules during admission and bed transfer",
      "Discharging or transferring out triggers a housekeeping clean request automatically",
    ],
    safetyRule: "Occupied beds cannot be double-assigned; gender-restricted wards reject incompatible admissions.",
    screenshots: [
      { id: "19-beds", caption: "Live ward and bed board", route: "/beds" },
      { id: "20-beds-setup", caption: "Wards, rooms, bed units and daily tariffs", route: "/beds/setup" },
    ],
  },
  {
    slug: "nursing",
    name: "Nursing Care (Tasks, SBAR & I/O)",
    category: "Inpatient, nursing & critical care",
    summary: "Shift medication & vitals task board, structured SBAR shift handovers with acknowledgement, and 24-hour fluid intake/output chart.",
    whoUsesIt: ["Nurses", "Doctors"],
    routes: [
      { label: "Nurse tasks", href: "/nursing/tasks" },
      { label: "Shift handover", href: "/nursing/handover" },
      { label: "Intake and output", href: "/nursing/intake-output" },
    ],
    highlights: [
      "Ward-filtered task list of due medication doses and scheduled vitals",
      "One SBAR handover per admission per shift, editable by the author until acknowledged by incoming nurse",
      "Fluid balance chart totals oral/IV/tube intake vs urine/drain/vomit/stool output",
    ],
    safetyRule: "Acknowledged SBAR handovers lock permanently; wrong I/O entries are marked entered in error.",
    screenshots: [
      { id: "21-nursing-tasks", caption: "Nursing shift tasks by ward", route: "/nursing/tasks" },
      { id: "22-nursing-handover", caption: "SBAR shift handover board", route: "/nursing/handover" },
      { id: "23-nursing-io", caption: "Fluid intake and output chart", route: "/nursing/intake-output" },
    ],
  },
  {
    slug: "icu",
    name: "Intensive Care Unit (ICU)",
    category: "Inpatient, nursing & critical care",
    summary: "Hourly critical-care flowsheet tracking hemodynamic vitals, computed MAP, ventilator modes/settings and urine output.",
    whoUsesIt: ["ICU nurses", "Doctors"],
    routes: [{ label: "ICU charts", href: "/icu" }],
    highlights: [
      "Automatically lists patients occupying ICU-type beds",
      "Computes Mean Arterial Pressure (MAP) and flags out-of-range parameters Low/High",
    ],
    safetyRule: "Hourly observations are immutable once charted and can only be marked entered in error.",
    screenshots: [{ id: "24-icu", caption: "ICU active patients and flowsheet access", route: "/icu" }],
  },
  {
    slug: "ot",
    name: "Operation Theatre (OT)",
    category: "Inpatient, nursing & critical care",
    summary: "Theatre scheduling without overlaps, enforced WHO Surgical Safety Checklist, operative & anaesthesia notes and post-completion addenda.",
    whoUsesIt: ["Surgeons", "Anaesthetists", "OT nurses", "Admin"],
    routes: [
      { label: "Theatre schedule", href: "/ot" },
      { label: "OT setup", href: "/ot/theatres" },
    ],
    highlights: [
      "Prevents overlapping surgery bookings in the same theatre",
      "Enforces WHO Sign In → Time Out → Sign Out sequence before surgery completion",
      "Locks operative notes upon completion while allowing timestamped addenda",
    ],
    safetyRule: "A surgery cannot be marked completed until WHO checklist and operative notes are filled.",
    screenshots: [
      { id: "25-ot", caption: "Operation theatre day schedule and booking status", route: "/ot" },
      { id: "26-ot-theatres", caption: "Operation theatres configuration", route: "/ot/theatres" },
    ],
  },
  {
    slug: "specialty",
    name: "Specialty Clinics",
    category: "Inpatient, nursing & critical care",
    summary: "Dedicated longitudinal workflows for Antenatal Care (ANC), Haemodialysis sessions and Physiotherapy treatment plans.",
    whoUsesIt: ["Doctors", "Nurses"],
    routes: [{ label: "Specialty clinics", href: "/specialty" }],
    highlights: [
      "ANC pregnancy tracking and scheduled antenatal visit metrics",
      "Dialysis pre/post weight, ultrafiltration and access monitoring",
      "Physiotherapy exercise plans and session progress logs",
    ],
    safetyRule: "All specialty clinical entries support entered-in-error correction without hard deletion.",
    screenshots: [{ id: "27-specialty", caption: "Antenatal, dialysis and physiotherapy clinics", route: "/specialty" }],
  },
  {
    slug: "cssd",
    name: "CSSD (Sterile Services)",
    category: "Inpatient, nursing & critical care",
    summary: "Surgical instrument set tracking, autoclave sterilisation loads, chemical/biological indicators and automatic load recall on failure.",
    whoUsesIt: ["CSSD staff", "Nurses"],
    routes: [
      { label: "Instrument sets", href: "/cssd" },
      { label: "Steriliser cycles", href: "/cssd/cycles" },
    ],
    highlights: [
      "Tracks instrument sets from dirty return → autoclave cycle → sterile shelf → OT issue",
      "Tracks sterile-until expiry dates and blocks issuing expired sets",
      "Failed biological/chemical indicator automatically recalls the entire autoclave load",
    ],
    safetyRule: "Expired or recalled instrument sets are blocked from issue at the API level.",
    screenshots: [
      { id: "28-cssd", caption: "Instrument sets inventory and sterile status", route: "/cssd" },
      { id: "29-cssd-cycles", caption: "Autoclave sterilisation cycles and indicator checks", route: "/cssd/cycles" },
    ],
  },
  {
    slug: "diet",
    name: "Diet & Kitchen",
    category: "Inpatient, nursing & critical care",
    summary: "Therapeutic diet masters, inpatient diet orders and ward-wise kitchen meal preparation and serving checklist.",
    whoUsesIt: ["Dietitians", "Doctors", "Nurses"],
    routes: [
      { label: "Kitchen meals", href: "/diet/kitchen" },
      { label: "Diet types", href: "/diet/types" },
    ],
    highlights: [
      "Ordering a new diet for an admitted patient automatically closes the previous diet order",
      "Kitchen view aggregates meal counts per ward and diet type and tracks served meals",
    ],
    safetyRule: "One active diet order per admitted patient at a time.",
    screenshots: [
      { id: "30-diet-kitchen", caption: "Ward-wise kitchen meal counts and served tracking", route: "/diet/kitchen" },
      { id: "31-diet-types", caption: "Hospital diet types and daily charges", route: "/diet/types" },
    ],
  },

  // 3. Diagnostics
  {
    slug: "lab",
    name: "Laboratory (LIS)",
    category: "Diagnostics",
    summary: "Test master with age/sex ranges, test packages, specimen collection, result entry, dual-person verification, outsourced tracking and reports.",
    whoUsesIt: ["Lab technicians", "Pathologists", "Front desk", "Doctors"],
    routes: [
      { label: "Lab worklist", href: "/lab" },
      { label: "Test master", href: "/lab/tests" },
      { label: "Lab packages", href: "/lab/packages" },
    ],
    highlights: [
      "Automatic flags (Low, High, Critical Low, Critical High) against age/sex reference ranges",
      "Outsourced sample tracking with external lab reference and overdue worklist filter",
      "Printable hospital-branded lab report and automatic doctor notification on release",
    ],
    safetyRule: "Maker-checker enforcement: the pathologist verifying a result cannot be the technician who entered it.",
    screenshots: [
      { id: "32-lab", caption: "Lab worklist and specimen tracking", route: "/lab" },
      { id: "32b-lab-order", caption: "Lab order parameters, reference flags and verification", route: "/lab/orders/[id]" },
      { id: "33-lab-tests", caption: "Versioned lab test master and normal ranges", route: "/lab/tests" },
    ],
  },
  {
    slug: "radiology",
    name: "Radiology & Imaging (RIS)",
    category: "Diagnostics",
    summary: "X-ray, CT, MRI and ultrasound worklist from order to structured report, second-person verification, addenda and PACS viewer link.",
    whoUsesIt: ["Radiologists", "Doctors", "Front desk"],
    routes: [{ label: "Imaging worklist", href: "/radiology" }],
    highlights: [
      "Receives orders from OPD consultations, inpatient stays and walk-ins",
      "Links directly to external PACS/DICOM viewer via PACS_VIEWER_URL and accession number",
      "Released reports are locked; post-release corrections use timestamped addenda",
    ],
    safetyRule: "Second-person verification separates report drafting from final release.",
    screenshots: [{ id: "35-radiology", caption: "Radiology imaging worklist", route: "/radiology" }],
  },
  {
    slug: "bloodbank",
    name: "Blood Bank",
    category: "Diagnostics",
    summary: "Donor eligibility registry, per-bag component stock with screening, cross-matching, bag issue to bill and transfusion reactions.",
    whoUsesIt: ["Blood bank staff", "Doctors", "Nurses"],
    routes: [
      { label: "Blood stock", href: "/bloodbank" },
      { label: "Blood requests", href: "/bloodbank/requests" },
      { label: "Donors", href: "/bloodbank/donors" },
    ],
    highlights: [
      "Tracks every individual bag by component (PRBC, FFP, Platelets, Whole Blood) and expiry",
      "Screening gate ensures only cleared bags enter available stock",
      "Issuing a cross-matched bag automatically adds the charge to the patient's bill",
    ],
    safetyRule: "Blood bags cannot be issued without a compatible cross-match against the recipient patient.",
    screenshots: [
      { id: "36-bloodbank", caption: "Blood bank stock by group and component", route: "/bloodbank" },
      { id: "37-bloodbank-requests", caption: "Blood requests and cross-match queue", route: "/bloodbank/requests" },
      { id: "38-bloodbank-donors", caption: "Blood donor registry and eligibility", route: "/bloodbank/donors" },
    ],
  },

  // 4. Pharmacy, store & equipment
  {
    slug: "pharmacy",
    name: "Pharmacy",
    category: "Pharmacy, store & equipment",
    summary: "Medicine master, batch/expiry GRNs, OPD dispensing with allergy guard, ward indents, counter sales, returns, supplier returns and NDPS register.",
    whoUsesIt: ["Pharmacists", "Nurses"],
    routes: [
      { label: "Pharmacy", href: "/pharmacy" },
      { label: "Dispense", href: "/pharmacy/dispense" },
      { label: "Ward indents", href: "/pharmacy/indents" },
      { label: "Expiry report", href: "/pharmacy/expiry" },
      { label: "Controlled drugs", href: "/pharmacy/register" },
    ],
    highlights: [
      "First-expiry-first-out (FEFO) batch selection with 30/60/90-day expiry valuation at cost",
      "Drug-allergy check and generic substitute suggestions during prescription dispensing",
      "Printable Schedule H/H1/X/NDPS controlled drug register with running batch balances",
      "Patient sales returns, ward returns, and expired-stock supplier credit returns",
    ],
    safetyRule: "Allergy mismatches block dispensing until an explicit override reason is saved; all stock changes write an immutable movement ledger row.",
    screenshots: [
      { id: "39-pharmacy", caption: "Pharmacy hub: today's sales, reorder alerts and expiry", route: "/pharmacy" },
      { id: "40-pharmacy-dispense", caption: "OPD prescription dispensing queue", route: "/pharmacy/dispense" },
      { id: "43-pharmacy-expiry", caption: "30/60/90-day medicine expiry report", route: "/pharmacy/expiry" },
      { id: "44-pharmacy-register", caption: "Schedule H/H1/X/NDPS controlled drugs register", route: "/pharmacy/register" },
    ],
  },
  {
    slug: "inventory",
    name: "Central Store & Procurement",
    category: "Pharmacy, store & equipment",
    summary: "Non-pharmacy consumables, surgical items and linen across storage locations, PO approval workflow, GRNs, indents and vendor returns.",
    whoUsesIt: ["Store keeper", "Nurses", "Management"],
    routes: [
      { label: "Store overview", href: "/inventory" },
      { label: "Items", href: "/inventory/items" },
      { label: "Indents", href: "/inventory/indents" },
      { label: "Purchase orders", href: "/inventory/purchase-orders" },
    ],
    highlights: [
      "Reorder-level dashboard with suggested order quantities and preferred suppliers",
      "Rack/room batch storage tracking and FEFO issuing against department indents",
      "Purchase order approval workflow prevents self-approval of your own PO",
    ],
    safetyRule: "Expired store batches are skipped during indent issue; PO approver cannot be the PO creator.",
    screenshots: [
      { id: "46-inventory", caption: "Central store overview and reorder suggestions", route: "/inventory" },
      { id: "48-inventory-indents", caption: "Department indents and issue status", route: "/inventory/indents" },
      { id: "49-inventory-po", caption: "Supplier purchase orders and approval", route: "/inventory/purchase-orders" },
    ],
  },
  {
    slug: "assets",
    name: "Biomedical Equipment & Assets",
    category: "Pharmacy, store & equipment",
    summary: "Hospital equipment register tracking warranty, AMC/CMC, preventive maintenance schedules, calibrations, depreciation and breakdowns.",
    whoUsesIt: ["Biomedical engineering", "All staff (report breakdown)", "Management"],
    routes: [
      { label: "Asset register", href: "/assets" },
      { label: "Maintenance due", href: "/assets/maintenance" },
      { label: "Breakdowns", href: "/assets/breakdowns" },
    ],
    highlights: [
      "Any clinical staff member can report a faulty device from the Breakdowns page",
      "Tracks preventive maintenance due/overdue dates and calibration certificates",
    ],
    safetyRule: "Condemned assets preserve complete maintenance and breakdown history.",
    screenshots: [
      { id: "50-assets", caption: "Equipment and biomedical asset register", route: "/assets" },
      { id: "51-assets-maintenance", caption: "Preventive maintenance due schedule", route: "/assets/maintenance" },
      { id: "52-assets-breakdowns", caption: "Equipment breakdown tickets", route: "/assets/breakdowns" },
    ],
  },

  // 5. Billing, insurance & accounts
  {
    slug: "billing",
    name: "Billing, Tariffs & Payments",
    category: "Billing, insurance & accounts",
    summary: "Draft/final GST bills in integer paise, category tariffs, corporate clients, advance deposits, refunds, credit notes and daily collection.",
    whoUsesIt: ["Billing", "Front desk", "Management"],
    routes: [
      { label: "Bills", href: "/billing" },
      { label: "Receipts", href: "/billing/payments" },
      { label: "Tariffs", href: "/billing/tariffs" },
      { label: "Corporate clients", href: "/billing/corporates" },
    ],
    highlights: [
      "Locks service price and GST rate onto each bill line at creation time",
      "Discounts require a reason and separate approval permission (billing.discount.approve)",
      "Supports cash, card, UPI, bank transfer, cheque and advance deposit adjustments",
      "Credit notes adjust final bills cleanly without mutating issued invoices",
    ],
    safetyRule: "All money is stored in integer minor units (paise); over-payment is refused; final bills cannot be edited directly.",
    screenshots: [
      { id: "53-billing", caption: "Bills directory with paid and due balances", route: "/billing" },
      { id: "53b-bill-detail", caption: "Itemised bill with tax summary and receipts", route: "/billing/[id]" },
      { id: "54-billing-payments", caption: "Daily cash/UPI/card collection and receipts", route: "/billing/payments" },
      { id: "55-billing-tariffs", caption: "Patient category rate lists (tariffs)", route: "/billing/tariffs" },
    ],
  },
  {
    slug: "insurance",
    name: "Insurance & TPA Desk",
    category: "Billing, insurance & accounts",
    summary: "Insurer/TPA directory, patient policies, admission pre-authorisations, enhancements, claims ageing and settlement tracking.",
    whoUsesIt: ["Insurance desk", "Billing"],
    routes: [
      { label: "Pre-auths", href: "/insurance/preauths" },
      { label: "Claims", href: "/insurance/claims" },
      { label: "Patient policies", href: "/insurance/policies" },
    ],
    highlights: [
      "Tracks pre-auth queries, approved enhancements and payer share on final bills",
      "Monitors claim submission, deductions and settlement ageing",
    ],
    safetyRule: "Patient policy reads and claim records are audited per patient.",
    screenshots: [
      { id: "57-insurance-preauths", caption: "TPA pre-authorisations and enhancement tracking", route: "/insurance/preauths" },
      { id: "58-insurance-claims", caption: "Insurance claims and settlement ageing", route: "/insurance/claims" },
    ],
  },
  {
    slug: "accounts",
    name: "Accounts & Day-End Posting",
    category: "Billing, insurance & accounts",
    summary: "Double-entry chart of accounts, receipt/payment/journal/contra vouchers, ledger statements, day-end billing posting, trial balance and Tally export.",
    whoUsesIt: ["Accountant", "Management"],
    routes: [
      { label: "Chart of accounts", href: "/accounts" },
      { label: "Vouchers", href: "/accounts/vouchers" },
      { label: "Trial balance", href: "/accounts/trial-balance" },
      { label: "Day-end posting", href: "/accounts/day-end" },
    ],
    highlights: [
      "Posts daily hospital billing & collections into balanced accounting vouchers",
      "Exports vouchers for Tally and generates live Trial Balance as of any date",
    ],
    safetyRule: "Posted vouchers are never deleted; corrections use reversing journal entries.",
    screenshots: [
      { id: "60-accounts", caption: "Chart of accounts groups and ledgers", route: "/accounts" },
      { id: "62-accounts-trial-balance", caption: "Trial balance and Tally export", route: "/accounts/trial-balance" },
      { id: "63-accounts-day-end", caption: "Day-end billing posting and day book", route: "/accounts/day-end" },
    ],
  },

  // 6. Operations, HR & patient relations
  {
    slug: "staff",
    name: "Doctors & Staff Profiles",
    category: "Operations, HR & patient relations",
    summary: "Staff directory, department assignments, consultation fees per visit type, doctor schedules, leave blocks and ABDM HPR IDs.",
    whoUsesIt: ["Admin", "HR", "Front desk"],
    routes: [{ label: "Staff", href: "/staff" }],
    highlights: [
      "Generates login accounts directly from staff profiles",
      "Configures weekly doctor OPD working hours, slot durations and leave periods",
    ],
    safetyRule: "Staff deactivation revokes active access cleanly while preserving historical attribution.",
    screenshots: [{ id: "84-staff", caption: "Staff profiles, roles and schedules", route: "/staff" }],
  },
  {
    slug: "hr",
    name: "HR, Roster, Attendance & Payroll",
    category: "Operations, HR & patient relations",
    summary: "Shift definitions, weekly duty roster, self & admin attendance check-in/out, leave approval, credential expiry and monthly payroll.",
    whoUsesIt: ["HR", "All staff (self attendance & leave)"],
    routes: [
      { label: "My attendance", href: "/hr/me" },
      { label: "Duty roster", href: "/hr/roster" },
      { label: "Attendance", href: "/hr/attendance" },
      { label: "Leave", href: "/hr/leave" },
      { label: "Credentials", href: "/hr/credentials" },
      { label: "Payroll", href: "/hr/payroll" },
    ],
    highlights: [
      "Self-service check-in/check-out and leave application for every employee",
      "Tracks medical/nursing registration and licence expiry alerts",
      "Monthly payroll run with salary structures, half-day/leave adjustments and printable payslips",
    ],
    safetyRule: "Users cannot approve their own leave requests; payroll runs lock once finalised.",
    screenshots: [
      { id: "64-hr-roster", caption: "Department weekly duty roster", route: "/hr/roster" },
      { id: "65-hr-attendance", caption: "Monthly staff attendance grid", route: "/hr/attendance" },
      { id: "68-hr-payroll", caption: "Monthly payroll runs and payslips", route: "/hr/payroll" },
    ],
  },
  {
    slug: "housekeeping",
    name: "Housekeeping & Bed Turnaround",
    category: "Operations, HR & patient relations",
    summary: "Room and bed cleaning requests, checklist verification and automatic bed release upon verified discharge cleaning.",
    whoUsesIt: ["Housekeeping", "Nurses", "Front desk"],
    routes: [
      { label: "Housekeeping", href: "/housekeeping" },
      { label: "Checklists", href: "/housekeeping/checklists" },
    ],
    highlights: [
      "Bed release event from IPD discharge automatically creates a discharge-cleaning task",
      "Verifying the cleaning checklist transitions the bed from Cleaning back to Free",
    ],
    safetyRule: "A bed under cleaning cannot be admitted to until housekeeping verifies completion.",
    screenshots: [{ id: "69-housekeeping", caption: "Housekeeping cleaning requests board", route: "/housekeeping" }],
  },
  {
    slug: "ambulance",
    name: "Ambulance Dispatch & Fleet",
    category: "Operations, HR & patient relations",
    summary: "Live dispatch board, trip timelines and billing charges, plus vehicle fitness/insurance expiry and crew management.",
    whoUsesIt: ["Ambulance dispatch", "Front desk"],
    routes: [
      { label: "Ambulance board", href: "/ambulance" },
      { label: "Trips", href: "/ambulance/trips" },
      { label: "Fleet", href: "/ambulance/fleet" },
    ],
    highlights: [
      "Tracks pickup, on-route, hospital arrival and trip completion timestamps",
      "Monitors vehicle fitness certificates, insurance expiry and assigned drivers/paramedics",
    ],
    safetyRule: "Patient-linked ambulance trip reads are audited.",
    screenshots: [
      { id: "70-ambulance", caption: "Live ambulance dispatch board", route: "/ambulance" },
      { id: "71-ambulance-fleet", caption: "Ambulance fleet, fitness and crew", route: "/ambulance/fleet" },
    ],
  },
  {
    slug: "mortuary",
    name: "Mortuary & Cold Chambers",
    category: "Operations, HR & patient relations",
    summary: "Cold chamber occupancy board, body admission register, post-mortem status, death certificate details and relative/police handover.",
    whoUsesIt: ["Mortuary staff", "Admin"],
    routes: [
      { label: "Mortuary board", href: "/mortuary" },
      { label: "Body register", href: "/mortuary/cases" },
    ],
    highlights: [
      "Visual cold chamber occupancy showing days stored",
      "Printable death certificate details and formal release/handover log",
    ],
    safetyRule: "Medico-legal (MLC) bodies cannot be released without recording a Police NOC.",
    screenshots: [
      { id: "72-mortuary", caption: "Cold chambers occupancy board", route: "/mortuary" },
      { id: "73-mortuary-cases", caption: "Mortuary body register and release status", route: "/mortuary/cases" },
    ],
  },
  {
    slug: "crm",
    name: "Patient Relations (CRM)",
    category: "Operations, HR & patient relations",
    summary: "Lead enquiries from calls/walk-ins/camps, follow-up task queue, outreach campaigns, referring doctor tracking and complaints desk.",
    whoUsesIt: ["Patient relations", "Front desk"],
    routes: [
      { label: "Enquiries", href: "/crm" },
      { label: "Follow-ups", href: "/crm/tasks" },
      { label: "Campaigns", href: "/crm/campaigns" },
      { label: "Complaints", href: "/crm/complaints" },
    ],
    highlights: [
      "Tracks outreach health camps and referral doctor volumes",
      "Formal complaint intake, assignment, resolution and closure workflow",
    ],
    safetyRule: "Patient-linked CRM and complaint reads are written to the audit log.",
    screenshots: [
      { id: "74-crm", caption: "Patient enquiries pipeline", route: "/crm" },
      { id: "76-crm-complaints", caption: "Patient complaints desk", route: "/crm/complaints" },
    ],
  },

  // 7. Quality, analytics & system
  {
    slug: "quality",
    name: "Quality & NABH Accreditation",
    category: "Quality, analytics & system",
    summary: "Incident reporting (falls, medication errors, needle-sticks), RCA & CAPA actions, NABH quality indicators and compliance audits.",
    whoUsesIt: ["Quality manager", "All staff (report incident)", "Management"],
    routes: [
      { label: "Quality overview", href: "/quality" },
      { label: "Incidents", href: "/quality/incidents" },
      { label: "Quality indicators", href: "/quality/indicators" },
      { label: "Audits", href: "/quality/audits" },
    ],
    highlights: [
      "Any staff member can report an incident (optionally anonymously)",
      "Tracks Root Cause Analysis (RCA) and corrective/preventive actions (CAPA) with due dates",
      "Monthly NABH quality indicator trends and structured checklist audits",
    ],
    safetyRule: "Incident records preserve full status & CAPA history without deletion.",
    screenshots: [
      { id: "77-quality", caption: "Quality overview: open incidents and off-target indicators", route: "/quality" },
      { id: "79-quality-indicators", caption: "NABH monthly quality indicators", route: "/quality/indicators" },
    ],
  },
  {
    slug: "reports",
    name: "Operational Reports",
    category: "Quality, analytics & system",
    summary: "Daily summary, revenue by department/service, bed occupancy, pharmacy sales & stock value and pending dues with Excel/print export.",
    whoUsesIt: ["Management", "Accounts", "Pharmacists"],
    routes: [{ label: "Reports", href: "/reports" }],
    highlights: [
      "One-click Excel export and clean print pages across all operational reports",
      "Pending dues view audits patient-named read access",
    ],
    safetyRule: "Revenue and dues reports are split into separate permissions.",
    screenshots: [{ id: "81-reports", caption: "Operational reports hub", route: "/reports" }],
  },
  {
    slug: "mis",
    name: "Management MIS Dashboard",
    category: "Quality, analytics & system",
    summary: "Executive KPIs compared against previous period, doctor performance metrics and aggregated disease statistics.",
    whoUsesIt: ["Management"],
    routes: [{ label: "MIS dashboard", href: "/mis" }],
    highlights: [
      "Period-over-period comparisons for OPD visits, admissions, ALOS and collections",
      "Aggregated disease and doctor productivity views with zero raw patient PII exposure",
    ],
    safetyRule: "MIS endpoints return aggregate statistics without exposing individual patient identifiers.",
    screenshots: [{ id: "82-mis", caption: "Management MIS KPIs and comparisons", route: "/mis" }],
  },
  {
    slug: "ai",
    name: "AI Clinical Helpers & Usage Log",
    category: "Quality, analytics & system",
    summary: "Switch-controlled AI drafting helpers (discharge summaries, consult notes, lab explanations) with token and failure usage telemetry.",
    whoUsesIt: ["Doctors", "IT admin"],
    routes: [{ label: "AI usage", href: "/ai" }],
    highlights: [
      "Protected behind AI_PROVIDER switch (off by default, decision 0021)",
      "Usage telemetry logs token counts and errors without storing patient prompts or drafts",
    ],
    safetyRule: "No patient prompts or generated clinical drafts are stored in the AI usage table.",
    screenshots: [{ id: "83-ai", caption: "AI helpers usage telemetry and daily counts", route: "/ai" }],
  },
  {
    slug: "auth",
    name: "Users, Roles & Security",
    category: "Quality, analytics & system",
    summary: "Cookie-based JWT + rotating refresh auth, multi-role access, session revocation, temporary password expiry and privilege-escalation guard.",
    whoUsesIt: ["Hospital admin", "System admin", "IT admin"],
    routes: [
      { label: "Users", href: "/settings/users" },
      { label: "Roles", href: "/settings/roles" },
      { label: "My account", href: "/account" },
    ],
    highlights: [
      "23 default roles; users can hold multiple roles and receive the union of permissions",
      "Last-admin lock prevents removing the final admin; users cannot grant permissions they lack",
      "Log-out-everywhere immediately invalidates cached access sessions",
    ],
    safetyRule: "Rotating refresh tokens detect reuse; failed logins trigger automatic account lockout.",
    screenshots: [
      { id: "85-settings-users", caption: "Staff login accounts and active sessions", route: "/settings/users" },
      { id: "86-settings-roles", caption: "Role permissions matrix", route: "/settings/roles" },
    ],
  },
  {
    slug: "audit",
    name: "Append-Only Audit Log",
    category: "Quality, analytics & system",
    summary: "Tamper-resistant audit trail of every mutation (with field diffs) and every patient record read across clinical and billing screens.",
    whoUsesIt: ["Management", "Admin", "IT admin"],
    routes: [{ label: "Audit log", href: "/settings/audit-log" }],
    highlights: [
      "Written inside the saving database transaction so business writes and audit rows stay atomic",
      "Restricted hospital_app database role has INSERT/SELECT only on audit_log (no UPDATE/DELETE)",
    ],
    safetyRule: "Database permissions enforce append-only immutability on the audit table.",
    screenshots: [{ id: "87-settings-audit-log", caption: "Filterable append-only audit log", route: "/settings/audit-log" }],
  },
  {
    slug: "settings",
    name: "Hospital Setup & Masters",
    category: "Quality, analytics & system",
    summary: "Hospital profile (powers the public site and print headers), departments, service/charge master, GST tax rates and ID numbering formats.",
    whoUsesIt: ["Admin", "Hospital admin"],
    routes: [
      { label: "Hospital profile", href: "/settings/hospital" },
      { label: "Departments", href: "/settings/departments" },
      { label: "Services", href: "/settings/services" },
      { label: "Taxes", href: "/settings/taxes" },
      { label: "ID formats", href: "/settings/id-formats" },
    ],
    highlights: [
      "Configurable financial-year prefixes and sequential counters for MRN, bills, admissions and indents",
      "Service and GST changes apply forward-only without rewriting past bills",
    ],
    safetyRule: "Sequence generation runs inside transactions to prevent duplicate MRNs or bill numbers.",
    screenshots: [
      { id: "88-settings-hospital", caption: "Hospital profile and ABDM HFR configuration", route: "/settings/hospital" },
      { id: "90-settings-services", caption: "Service and charge master", route: "/settings/services" },
      { id: "92-settings-id-formats", caption: "Financial-year ID numbering formats", route: "/settings/id-formats" },
    ],
  },
  {
    slug: "sysadmin",
    name: "System Admin & Backups",
    category: "Quality, analytics & system",
    summary: "Runtime health (database, migrations, external integration switches), hospital-wide staff announcements and backup/restore test logs.",
    whoUsesIt: ["System admin", "IT admin"],
    routes: [
      { label: "System status", href: "/sysadmin" },
      { label: "Announcements", href: "/sysadmin/announcements" },
      { label: "Backups", href: "/sysadmin/backups" },
    ],
    highlights: [
      "Displays live DB health, Prisma schema migration status and active feature switches",
      "Maintenance banners appear automatically across the staff dashboard",
      "Tracks scheduled backup runs and verified restore drills",
    ],
    safetyRule: "System-level controls are separated from Hospital Admin so clinical admins cannot alter infrastructure settings.",
    screenshots: [
      { id: "93-sysadmin", caption: "System status, migrations and integration switches", route: "/sysadmin" },
      { id: "94-sysadmin-announcements", caption: "Staff announcements and maintenance notices", route: "/sysadmin/announcements" },
      { id: "95-sysadmin-backups", caption: "Backup runs and restore verification log", route: "/sysadmin/backups" },
    ],
  },
];

export const ROLES: RoleDoc[] = [
  { name: "System admin", key: "admin", summary: "Full access to every clinical, operational and infrastructure module.", sidebarAreas: ["All 19 sidebar groups"] },
  { name: "Hospital admin", key: "hospital_admin", summary: "Runs the hospital (users, roles, masters, all departments) excluding system infrastructure.", sidebarAreas: ["All clinical, finance & admin groups"] },
  { name: "Doctor", key: "doctor", summary: "OPD consultations, e-prescriptions, IPD rounds, ICU/OT notes, discharge summary, EMR, AI drafts.", sidebarAreas: ["Patients", "Emergency", "Inpatient care", "Diagnostics (read/order)"] },
  { name: "Nurse", key: "nurse", summary: "Vitals, MAR doses, SBAR shift handover, I/O chart, ICU flowsheet, ward indents, housekeeping requests.", sidebarAreas: ["Patients", "Emergency", "Inpatient care", "Wards & beds", "Pharmacy indents"] },
  { name: "Front desk", key: "front_desk", summary: "Registration, appointments, queue TV, enquiry desk, visitor passes, admissions, OPD billing & ambulance.", sidebarAreas: ["Patients", "Front desk", "Emergency", "Wards & beds", "Billing"] },
  { name: "Billing", key: "billing", summary: "Bills, payments, deposits, refunds, credit notes, discharge clearance and payment links.", sidebarAreas: ["Billing", "Insurance (read)", "IPD (read/clear)"] },
  { name: "Accountant", key: "accountant", summary: "Chart of accounts, vouchers, day-end billing posting, trial balance and Tally export.", sidebarAreas: ["Accounts", "Billing (read)", "Reports"] },
  { name: "Insurance desk", key: "insurance_desk", summary: "Insurers/TPAs, patient policies, admission pre-authorisations and claims settlement.", sidebarAreas: ["Insurance", "Billing (read)", "IPD (read)"] },
  { name: "Pharmacist", key: "pharmacist", summary: "Medicine master, FEFO batches, OPD dispensing, ward indents, counter sales, returns and NDPS register.", sidebarAreas: ["Pharmacy", "Store (read)", "Billing"] },
  { name: "Lab", key: "lab", summary: "Test master, sample collection, result entry, dual-person verification, outsourced tests and radiology.", sidebarAreas: ["Laboratory", "Radiology"] },
  { name: "CSSD", key: "cssd", summary: "Sterile instrument sets, autoclave cycles, indicator verification and recall management.", sidebarAreas: ["CSSD (Inpatient care)"] },
  { name: "Blood bank", key: "blood_bank", summary: "Donors, screening, component bag inventory, cross-matching, bag issue and reactions.", sidebarAreas: ["Blood bank"] },
  { name: "Dietitian", key: "dietitian", summary: "Diet masters, inpatient diet orders and kitchen ward meal serving list.", sidebarAreas: ["Diet & kitchen", "Hospital setup"] },
  { name: "Mortuary", key: "mortuary", summary: "Cold chambers, body register, death certificate details and relative/police release.", sidebarAreas: ["Mortuary"] },
  { name: "Store", key: "store", summary: "Central inventory items, locations, purchase orders, GRNs, vendor returns and department issues.", sidebarAreas: ["Store"] },
  { name: "Housekeeping", key: "housekeeping", summary: "Cleaning requests, checklists and freeing beds after verified discharge cleaning.", sidebarAreas: ["Wards & beds (Housekeeping)"] },
  { name: "Biomedical engineering", key: "biomedical", summary: "Equipment register, preventive maintenance, calibrations and breakdown resolution.", sidebarAreas: ["Equipment"] },
  { name: "Ambulance dispatch", key: "ambulance_dispatch", summary: "Ambulance dispatch board, trip timelines, fleet fitness and crew management.", sidebarAreas: ["Front desk (Ambulance)"] },
  { name: "Patient relations", key: "crm", summary: "Enquiries, follow-ups, campaigns, referral sources, complaints and portal feedback.", sidebarAreas: ["Patient relations"] },
  { name: "HR", key: "hr", summary: "Staff profiles, shifts, duty roster, attendance, leave approvals, credentials and payroll.", sidebarAreas: ["HR", "Staff and access"] },
  { name: "Quality manager", key: "quality_manager", summary: "NABH quality dashboard, incident RCA/CAPA, monthly indicators and audits.", sidebarAreas: ["Quality"] },
  { name: "Management", key: "management", summary: "MIS KPIs, operational reports, audit log, PO approvals, discount approvals and bill cancellations.", sidebarAreas: ["Reports", "MIS", "Accounts (read)", "Staff and access"] },
  { name: "IT admin", key: "it_admin", summary: "System status, announcements, backup logs, user session management, AI usage and audit log.", sidebarAreas: ["System", "Staff and access", "Reports (AI usage)"] },
];

export const SAFETY_CONTROLS = [
  {
    title: "Dual-person verification & maker-checker",
    detail: "Lab technicians cannot verify their own results, PO creators cannot approve their own purchase orders, leave applicants cannot approve their own leave, and discounts require billing.discount.approve.",
  },
  {
    title: "Optimistic locking & idempotency",
    detail: "Every update sends the loaded record version (409 on stale edits). Every authenticated POST honours an Idempotency-Key so double-clicks never create duplicate bills, admissions or orders.",
  },
  {
    title: "No hard-deletes on clinical records",
    detail: "Vitals, nursing notes, emergency/MLC entries, ICU readings, I/O charts and specialty notes use 'entered in error' with a recorded reason so clinical timelines stay intact.",
  },
  {
    title: "External integrations behind switches",
    detail: "SMS/WhatsApp (MESSAGING_PROVIDER), PACS (PACS_VIEWER_URL), AI helpers (AI_PROVIDER), Video calls, Payment Gateway and ABDM start safely disabled until configured.",
  },
];

export const THEME_SHOWCASE: ScreenShotRef[] = [
  { id: "01-dashboard", caption: "Day theme — calm light surface for bright clinic rooms", route: "/dashboard" },
  { id: "96-dark-dashboard", caption: "Night-shift theme — low-glare dark tokens for night wards", route: "/dashboard" },
  { id: "97-dark-beds", caption: "Night-shift theme — live ward & bed board", route: "/beds" },
  { id: "98-dark-ipd", caption: "Night-shift theme — inpatient worklist", route: "/ipd" },
];

export const EXTRA_GALLERY_SCREENSHOTS: ScreenShotRef[] = [
  { id: "00-public-home", caption: "Hospital public website", route: "/" },
  { id: "00b-login", caption: "Staff login", route: "/login" },
  { id: "00c-guide", caption: "Interactive system guide", route: "/guide" },
  { id: "01-dashboard", caption: "Staff home dashboard", route: "/dashboard" },
  { id: "04-patient-duplicates", caption: "Duplicate patient records", route: "/patients/duplicates" },
  { id: "34-lab-packages", caption: "Laboratory test packages", route: "/lab/packages" },
  { id: "41-pharmacy-indents", caption: "Ward medicine indents", route: "/pharmacy/indents" },
  { id: "42-pharmacy-sales", caption: "Pharmacy counter sales", route: "/pharmacy/sales" },
  { id: "45-pharmacy-medicines", caption: "Medicine master", route: "/pharmacy/medicines" },
  { id: "47-inventory-items", caption: "Central store items", route: "/inventory/items" },
  { id: "56-billing-corporates", caption: "Corporate clients & credit terms", route: "/billing/corporates" },
  { id: "59-insurance-policies", caption: "Patient insurance policies", route: "/insurance/policies" },
  { id: "61-accounts-vouchers", caption: "Accounting vouchers", route: "/accounts/vouchers" },
  { id: "66-hr-leave", caption: "Leave approvals & balances", route: "/hr/leave" },
  { id: "67-hr-credentials", caption: "Staff licences & credentials", route: "/hr/credentials" },
  { id: "75-crm-campaigns", caption: "Health camps & campaigns", route: "/crm/campaigns" },
  { id: "78-quality-incidents", caption: "Incident register & CAPA", route: "/quality/incidents" },
  { id: "80-quality-audits", caption: "Compliance checklists & audits", route: "/quality/audits" },
  { id: "89-settings-departments", caption: "Clinical & support departments", route: "/settings/departments" },
  { id: "91-settings-taxes", caption: "GST & tax rates", route: "/settings/taxes" },
];

// Deduplicated gallery of every documented screen in numerical/workflow order.
export const ALL_SCREENSHOTS: ScreenShotRef[] = (() => {
  const seen = new Map<string, ScreenShotRef>();
  const add = (shot: ScreenShotRef) => {
    if (!seen.has(shot.id)) seen.set(shot.id, shot);
  };
  EXTRA_GALLERY_SCREENSHOTS.forEach(add);
  WORKFLOWS.forEach((w) => w.screenshots.forEach(add));
  MODULES.forEach((m) => m.screenshots.forEach(add));
  THEME_SHOWCASE.forEach(add);
  return Array.from(seen.values()).sort((a, b) => a.id.localeCompare(b.id));
})();
