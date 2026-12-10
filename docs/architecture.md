# Architecture

How Hospital fits together. For the reasons behind each choice, see [decisions/](decisions/).

## The big picture

```
Browser ──► Next.js web app (frontend/, port 3100)
              │  pages, forms, tables
              │  /api/* is forwarded unchanged ▼
            Express API (backend/, port 4100)
              │  routes → controller → service → repository
              ▼
            PostgreSQL
```

- The browser only ever talks to the web app. `next.config.ts` rewrites `/api/*` to the API, so the API's auth cookies are same-origin and need no CORS.
- The API is a **modular monolith**: one process and one database, split into modules with strict boundaries. Any module can later become its own service without rewriting the others.
- The web app and the API share **no code or types**. Their only agreement is `backend/openapi.yaml`.

## Modules

Every hospital module has the same name on both sides:

| Module | Web app | API | Owns tables | Phase |
| --- | --- | --- | --- | --- |
| auth | `frontend/features/auth` | `backend/src/modules/auth` | `auth_user`, `auth_user_role`, `auth_role`, `auth_role_permission`, `auth_permission`, `auth_refresh_token` | 1 |
| settings | `frontend/features/settings` | `backend/src/modules/settings` | `settings_hospital`, `settings_branch`, `settings_department`, `settings_tax`, `settings_service`, `settings_id_sequence` | 1 |
| audit | `frontend/features/audit` | `backend/src/audit` | `audit_log` | 1 |
| patients | `frontend/features/patients` | `backend/src/modules/patients` | `patients_patient`, `patients_allergy`, `patients_history_item`, `patients_vitals`, `patients_document`, `patients_consent` | 2 |
| staff | `frontend/features/staff` | `backend/src/modules/staff` | `staff_member`, `staff_consultation_fee`, `staff_schedule`, `staff_leave` | 2 |
| appointments | `frontend/features/appointments` | `backend/src/modules/appointments` | `appointments_appointment` | 3 |
| billing | `frontend/features/billing` | `backend/src/modules/billing` | `billing_bill`, `billing_bill_item`, `billing_payment`, `billing_tariff`, `billing_tariff_rate`, `billing_corporate`, `billing_credit_note` | 3 |
| opd | `frontend/features/opd` | `backend/src/modules/opd` | `opd_visit`, `opd_prescription_item`, `opd_order` | 3 |
| lab | `frontend/features/lab` | `backend/src/modules/lab` | `lab_test`, `lab_test_parameter`, `lab_test_range`, `lab_order`, `lab_order_item`, `lab_sample`, `lab_result` | 4 |
| pharmacy | `frontend/features/pharmacy` | `backend/src/modules/pharmacy` | `pharmacy_medicine`, `pharmacy_batch`, `pharmacy_purchase(_line)`, `pharmacy_sale(_line)`, `pharmacy_return(_line)`, `pharmacy_movement`, `pharmacy_adjustment` | 4 |
| beds | `frontend/features/beds` | `backend/src/modules/beds` | `beds_ward`, `beds_room`, `beds_bed`, `beds_tariff`, `beds_assignment` | 5 |
| ipd | `frontend/features/ipd` | `backend/src/modules/ipd` | `ipd_admission`, `ipd_note`, `ipd_medication_order`, `ipd_medication_dose`, `ipd_discharge_summary` | 5 |
| emergency | `frontend/features/emergency` | `backend/src/modules/emergency` | `emergency_case`, `emergency_note` (nurse tasks are derived from IPD) | 5 |
| inventory | `frontend/features/inventory` | `backend/src/modules/inventory` | `inventory_*` | 6 |
| reports | `frontend/features/reports` | `backend/src/modules/reports` | none: reads through other modules' services | 6 |
| notifications | `frontend/features/notifications` | `backend/src/modules/notifications` | `notifications_notification`, `notifications_outbound_message` | 6 |
| frontdesk | `frontend/features/frontdesk` | `backend/src/modules/frontdesk` | `frontdesk_visitor_pass` (reads beds, IPD, emergency and appointments through their services) | + |
| icu | `frontend/features/icu` | `backend/src/modules/icu` | `icu_flowsheet_entry` (ICU patients are the occupants of `ICU`-type beds, read through beds and IPD services) | + |
| nursing | `frontend/features/nursing` | `backend/src/modules/nursing` | `nursing_handover`, `nursing_io_entry` (nurse tasks stay in emergency) | + |
| cssd | `frontend/features/cssd` | `backend/src/modules/cssd` | `cssd_set`, `cssd_cycle`, `cssd_cycle_set`, `cssd_issue` (a failed indicator recalls the load) | + |
| ot | `frontend/features/ot` | `backend/src/modules/ot` | `ot_theatre`, `ot_surgery` (checklist as JSON, notes locked after completion), `ot_addendum` | + |
| portal | `frontend/features/portal` | `backend/src/modules/portal` | `portal_link`, `portal_family_link`, `portal_feedback` | + |
| radiology | `frontend/features/radiology` | `backend/src/modules/radiology` | `radiology_order`, `radiology_report`, `radiology_addendum` | + |
| bloodbank | `frontend/features/bloodbank` | `backend/src/modules/bloodbank` | `bloodbank_donor`, `bloodbank_donation`, `bloodbank_bag`, `bloodbank_request`, `bloodbank_crossmatch`, `bloodbank_reaction` | + |
| emr | `frontend/features/emr` | `backend/src/modules/emr` | `emr_problem` (reads clinical data across modules) | + |
| specialty | `frontend/features/specialty` | `backend/src/modules/specialty` | `specialty_pregnancy`, `specialty_anc_visit`, `specialty_dialysis_session`, `specialty_physio_plan`, `specialty_physio_session` | + |
| insurance | `frontend/features/insurance` | `backend/src/modules/insurance` | `insurance_payer`, `insurance_policy`, `insurance_preauth`, `insurance_claim` | + |
| accounts | `frontend/features/accounts` | `backend/src/modules/accounts` | `accounts_group`, `accounts_ledger`, `accounts_voucher`, `accounts_voucher_line`, `accounts_day_end` | + |
| hr | `frontend/features/hr` | `backend/src/modules/hr` | `hr_shift`, `hr_roster`, `hr_attendance`, `hr_leave_type`, `hr_leave`, `hr_credential`, `hr_salary_structure`, `hr_payroll_run`, `hr_payslip` | + |
| housekeeping | `frontend/features/housekeeping` | `backend/src/modules/housekeeping` | `housekeeping_checklist`, `housekeeping_request` | + |
| diet | `frontend/features/diet` | `backend/src/modules/diet` | `diet_type`, `diet_order`, `diet_meal_log` | + |
| ambulance | `frontend/features/ambulance` | `backend/src/modules/ambulance` | `ambulance_vehicle`, `ambulance_crew`, `ambulance_trip` | + |
| assets | `frontend/features/assets` | `backend/src/modules/assets` | `assets_asset`, `assets_pm_schedule`, `assets_pm_visit`, `assets_breakdown`, `assets_calibration` | + |
| mortuary | `frontend/features/mortuary` | `backend/src/modules/mortuary` | `mortuary_chamber`, `mortuary_case` | + |
| crm | `frontend/features/crm` | `backend/src/modules/crm` | `crm_lead`, `crm_followup`, `crm_campaign`, `crm_referral_source`, `crm_complaint` | + |
| quality | `frontend/features/quality` | `backend/src/modules/quality` | `quality_incident`, `quality_indicator`, `quality_indicator_value`, `quality_checklist`, `quality_audit` | + |
| mis | `frontend/features/mis` | `backend/src/modules/mis` | none: aggregated KPIs across clinical and billing services | + |
| ai | `frontend/features/ai` | `backend/src/modules/ai` | `ai_usage_log` (telemetry only; no prompts or drafts stored) | + |
| sysadmin | `frontend/features/sysadmin` | `backend/src/modules/sysadmin` | `sysadmin_announcement`, `sysadmin_backup_run` | + |

The full map is in [features.md](features.md#module-map).

### Module boundaries

- A module's tables are touched only by that module's repository.
- Another module gets that data by calling the owning module's service, imported from its `index.ts`. Tables of different modules are not linked with Prisma relations; they hold plain UUID columns.
- Side effects in other modules go through domain events (`common/events.ts`), handled inside the publisher's transaction, so a failing subscriber undoes the whole change:
  - `OpdVisitCompleted` → lab creates one order for the visit's lab tests (once, even if delivered twice).
  - `LabResultVerified`, `LabCriticalResult` → notifications for the ordering doctor (their staff record's login) and the verifiers.
  - `IpdPatientAdmitted` → a notification for the admitting doctor.
  - `PharmacyStockLow`, `InventoryStockLow` → a low-stock notification for pharmacy or store staff.
  - `PatientsMerged` → every module holding a patient id moves its rows to the kept record (decision 0020). A new module that stores `patient_id` registers a handler in `app.ts`.
- Messages to patients (SMS, WhatsApp) go through `outboundService.queue` in notifications: saved in the outbox in the caller's transaction, sent after commit by the driver `MESSAGING_PROVIDER` picks, or kept as "not sent" while it is `none` (decision 0021).
- A bill keeps the tariff it was priced on and the payer's share (company, insurer, scheme). What is due from the patient is total − payer share − credit notes − paid. Credit notes lower the due amount of a final bill; they never edit it.
- Inpatient discharge runs in one transaction on the admission version: signed summary, final bill with room charges by day, deposit applied, then clearance. An unpaid balance is refused (`UNPAID_BALANCE`) unless someone with `ipd.discharge.clear` records a reason.

## A request through the API

```
HTTP request
  → helmet, CORS, request id, logging, JSON body, cookies
  → authenticate        who is calling (access token from Bearer header or cookie)
  → route access rule   'public' | 'session' | 'authenticated' | { permission }
  → validate(...)       Zod parses body, query and params into req.valid
  → controller          one service call, sends JSON
  → service             business rules, transactions, audit entries
  → repository          the only code that runs Prisma queries
  → PostgreSQL
errors at any step → error handler → { code, message, details }
```

Responses:

- One record: `{ "data": { ... } }`
- A list: `{ "data": [ ... ], "meta": { "page", "pageSize", "total" } }`. Lists that can grow are always paginated, searched and sorted on the server. `?sort=fullName` sorts A to Z and `?sort=-fullName` Z to A; each list allows only the columns it names (`sortQuery` in `common/pagination.ts`), and a sort always ends with the id so no row repeats across pages.
- An error: `{ "code": "VALIDATION_ERROR", "message": "Some fields are missing or invalid.", "details": [ { "path", "message" } ] }`. `message` is written to be shown to staff.
- The database is unreachable or not set up: `503 DATABASE_UNAVAILABLE`. The log gets one line saying how to fix it (`database/connection-problem.ts`), never the password or a stack trace.

## Authentication

1. **Login** (`POST /api/v1/auth/login`) checks the password (bcrypt). It sets three cookies:
   - `hs_access`: a JWT valid for 15 minutes, httpOnly, sent to `/api`.
   - `hs_refresh`: a random token, httpOnly, sent only to `/api/v1/auth`. Only its SHA-256 hash is stored.
   - `hs_session`: a non-secret hint that a session exists, read by the web app's `proxy.ts` to redirect to `/login`. The API never trusts it.

   Mobile apps or scripts can use the `accessToken` and `refreshToken` from the response body instead.
2. **Refresh**: when an API call returns 401, the web app's `apiRequest` calls `POST /auth/refresh` once and retries. Each refresh **rotates** the token. A session ends after 12 hours at most, however active the user is.
3. **Stolen token detection**: a refresh token that is reused after rotation ends its whole session. A reuse within 30 seconds is treated as two tabs refreshing together, not theft.
4. **Lockout**: 5 wrong passwords lock the account for 15 minutes. A per-IP limit also applies to the login endpoint.
5. **Temporary passwords**: new accounts and admin resets must change the password before anything else works (`PASSWORD_CHANGE_REQUIRED`).
6. **Inactivity**: the web app logs out after the hospital's idle limit (Hospital profile, default 15 minutes), with a one-minute warning. Activity in any tab counts. The API enforces it too: a refresh after more than the idle limit without requests ends the whole session (`SESSION_IDLE`), which covers a laptop closed and reopened later or a copied cookie. Temporary passwords stop working after 72 hours (`TEMPORARY_PASSWORD_TTL_HOURS`).
7. **Sessions**: each login on a device is a session (one refresh token family). The access token carries its session id, and the API refuses it as soon as the session ends. That happens at logout, "log out other devices" (My account), an admin's "log out" or "log out everywhere", a password change or reset, or deactivation.

## User management

- **Users** (`/settings/users`) are login accounts. **Staff** (`/staff`) are the people who work at the hospital. A staff member can have one login, and a login belongs to one staff member at most.
- **Creating a login:** for staff, use **Create login** on their staff profile; it creates the account and links it in one step, with the name and phone from the profile. People who are not on the staff list (for example IT support) are added under Users.
- **Temporary passwords** can be typed by the admin or generated (`Kx7m-Pq4t-Rz9w`). A generated one is shown once and never stored in clear. Either way, the user must choose their own at first login.
- **The user page** (`/settings/users/[id]`) shows the account, its linked staff profile, the devices it is logged in on, and its recent audit activity. Actions: edit, reset password, unlock, deactivate or reactivate, log out on one device or everywhere.
- **When someone leaves**, mark them inactive on their staff profile and tick "also deactivate their login". They are logged out at once, and all their records and history are kept.
- **My account** (`/account`) lets every user see their details, change their password and theme, and log out their other devices.
- **Permissions:** `users.read`, `users.create`, `users.update` (details, role, unlock), `users.deactivate`, `users.reset_password`, `users.sessions.manage` (see and end other users' sessions; Admin only by default).

## Permissions

- Permissions are strings such as `settings.masters.manage`. The catalog lives in code: `backend/src/modules/auth/permissions.ts`.
- A role is a bundle of permissions. Admins edit bundles on the Roles and permissions screen.
- A user can hold several roles (for example Doctor and Management for a department head); their permissions are the union of all their roles (`auth_user_role`). The Admin role always has every permission, and the last active Admin cannot be deactivated or moved to another role. The check locks the Admin role row first, so two people removing different Admins at the same moment cannot both succeed.
- No one can give access they do not have (`auth/access-guard.ts`). Giving a user a role, or adding a permission to a role, needs every permission involved: otherwise 403 `PRIVILEGE_ESCALATION`. Editing, resetting, unlocking or logging out another user needs every permission that user has: otherwise 403 `TARGET_MORE_PRIVILEGED`. So only an Admin can manage an Admin. The web app disables the roles and permissions you cannot give.
- **Deny by default**: every API route must state its access rule, or it does not compile.
- The web app hides what a role cannot use (`usePermission`, `RequirePermission`, the sidebar), but the API is what enforces it.
- A permission change reaches logged-in users within 30 seconds (the session cache).

## Audit log

- Every change to users, roles and settings writes an `audit_log` row **in the same transaction** as the change, with field-by-field before and after values.
- Logins, failed logins, logouts and password changes are logged too, with IP and browser.
- Patient modules also log reads of a patient record, its vitals, timeline and documents (with `patient_id`).
- The table is append-only: a database trigger rejects UPDATE, DELETE and TRUNCATE, and the API's own login (`hospital_app`) has no such privileges anyway. See [decision 0009](decisions/0009-restricted-database-login.md).

## Human-readable IDs

MRNs, bill numbers, receipt numbers and similar come from `settings_id_sequence`, e.g. `MRN-2026-000123`.

- `settingsService.nextId(ctx, 'patient_mrn', tx)` takes the next number with an atomic `UPDATE ... RETURNING`, so two people registering at once never get the same MRN.
- Call it inside the transaction that saves the record, so a failed save does not use up a number.
- Admins can move the next number up (to continue from an old system), never down. The first number issued keeps that starting value.
- Prefix, digits and year display can be changed only until the first ID is issued (`ID_FORMAT_LOCKED` after that), so every printed ID of a kind looks the same.
- Each sequence has a reset rule: **never**, **calendar year** (1 January) or **financial year** (1 April, shown in IDs as `26-27`), in the hospital's time zone.
  - MRNs never restart (`MRN_NEVER_RESETS`): a patient keeps one for life.
  - Bills, pharmacy sales and receipts restart each financial year by default.
  - A rule that restarts must include the year, or IDs would repeat (`ID_WOULD_REPEAT`).
- Bills and pharmacy sales are GST invoices, so their IDs may have at most 16 characters (`ID_TOO_LONG`): `BILL-26-27-00001`.

## Patient records

- **Registration** gives the next MRN and checks for possible duplicates first: same ID proof, same phone number (last 10 digits), or same name with a similar age. If any are found, the API answers `409 POSSIBLE_DUPLICATES` with the matches and the reasons. Staff open the existing record, or confirm and register again with `confirmNotDuplicate: true`.
- **ID proof numbers** are encrypted, and only the last 4 characters are ever returned ([decision 0007](decisions/0007-sensitive-fields-and-patient-files.md)). **Aadhaar numbers are not stored at all**: only the last 4 digits and a keyed hash, after a Verhoeff check ([decision 0008](decisions/0008-aadhaar-numbers-are-not-stored.md)).
- **Phone numbers** are Indian numbers stored as digits only (`src/common/phone.ts`). A typed leading 0 is kept, because `080…` may be a landline. Numbers are compared by their last 10 digits.
- **Names and sex:** first, optional middle and last name; `fullName` joins them for search. Sex can be `UNKNOWN` for an unconscious or unidentified patient brought to emergency.
- **Allergies** have three states, and the patient banner always shows one: listed allergies, "No known allergies" (checked, none found), or "Allergies not recorded" (never asked). It is never blank. Each allergy has a type (drug, food, other); drug allergies are labelled as such, because prescribing will check them.
- **Medical history** is saved as whole lists. Items left out are soft-deleted, so what was once recorded stays in the database. Chronic conditions may carry an ICD-10 code (`E11.9`).
- **Vitals** are never deleted. A wrong reading is marked "entered in error" and hidden. The API flags each reading (`flags`: H, L, and urgent H!/L!) against ranges for the patient's age at the time (`patients/vitals-flags.ts`): infant, 1–2, 3–5, 6–12, 13–17 years and adult. Any fever under 3 months is urgent. The ranges draw attention; they are not a diagnosis, and the clinical team should review them before go-live.
- **Documents** are PDF, JPEG or PNG files, checked by content, kept in file storage and opened only through the API.
- **Audit:** every view of a patient record or document is a `read` entry with `patient_id` set. Changes record before and after values, with ID numbers masked.

## Data conventions

| Rule | Why |
| --- | --- |
| UUID v7 ids; `created_at`, `updated_at`, `created_by`, `updated_by` on business tables | Traceability; ids sort by time |
| `hospital_id` and `branch_id` on business tables | Multi-branch later without migrating old data |
| Table names prefixed by module (`settings_tax`) | Clear ownership |
| Money in integer minor units (`price_minor` in paise) | No rounding errors |
| Sensitive identifiers encrypted, with a blind index for exact lookups | ID numbers are useless if the database leaks |
| Tax rates in basis points (1800 = 18%) | Same |
| Times in UTC (`timestamptz`), shown in the hospital's time zone. Every database session is set to UTC (`database/client.ts`), whatever the server's own time zone | One source of truth |
| Deactivate rather than delete; soft delete (`deleted_at`) for clinical and financial records | Never lose patient or money history |
| Bills keep the price and tax rate they were made with | Price changes affect new bills only |
| Schema changes only through committed Prisma migrations | Every environment matches |
| Editable records carry a `version`; every edit sends the version it loaded and a stale one gets 409 `STALE_RECORD` (`common/optimistic-lock.ts`). The web app then reloads what is on screen | Two people editing the same patient or price never silently overwrite each other |
| Logged-in POSTs accept an `Idempotency-Key`; a retry with the same key and request replays the first success for 24 hours (`common/idempotency.ts`, table `common_idempotency_key`). The web app sends one per create form (`useIdempotencyKey`) | A lost response on ward Wi-Fi and a second click do not register the patient twice |

## Web app structure

```
frontend/
├── app/                  Routes only: each page renders one feature component
│   ├── (public)/         / : the hospital's public website, /guide (/docs): interactive system guide, /my/[token]: shared patient link
│   ├── (auth)/           /login, /change-password (centred card, no sidebar)
│   ├── (dashboard)/      Everything behind login, inside the staff layout; staff home at /dashboard
│   ├── (display)/        /queue-display: waiting-room TV token screen
│   └── not-found.tsx     Any address that matches no page
├── features/<module>/
│   ├── api/              Calls to the API, through apiRequest
│   ├── hooks/            TanStack Query hooks: the only way components get server data
│   ├── schemas/          Zod schemas for forms
│   ├── components/
│   ├── types.ts          Response types, matching openapi.yaml
│   └── index.ts          The only file other code may import
├── shared/               Used by several features, owned by none (cannot import features)
│   ├── components/       Button, Field, DataTable, Dialog, StatusPill, StaffShell, HealingLoader,
│   │                     skeletons, Toaster, ... (catalogue: shared/components/README.md)
│   ├── hooks/            usePermission, useDebouncedValue, useListState, useIdempotencyKey
│   ├── lib/              api-client, format, forms, session-context, theme, toast
│   └── config/           navigation (sidebar links and their permissions)
├── providers/            TanStack Query client
├── scripts/              screenshots.mjs (Playwright capture after details load)
└── proxy.ts              Redirects to /login when there is no session (allows /, /login, /guide, /docs, /my/*)
```

ESLint enforces the boundaries: no imports of another feature's internal files, and nothing in `shared/` imports from `features/`.

The look follows the Hospital design system ([design-system/](design-system/)). Its tokens are CSS variables in `frontend/app/globals.css`, including the night-shift dark theme.

How screens behave, the same everywhere:

- **Lists**: `useListState` (page, search, filters, sort) plus the shared `DataTable`, configured by props: sortable columns, row actions, clickable rows, toolbar, pagination, loading, errors.
- **Loading**: grey skeletons in the shape of the content, with `HealingLoader` (Hospital's own animation, a nurse by a patient's bed). Never the bare word "Loading".
- **Feedback**: a short toast after a save; errors stay inline next to the form.
- **Motion**: Framer Motion for component motion (page cascades, gliding highlights, toasts, dialogs, hover lifts) and GSAP for timelines (the liquid theme change, intros, count-ups, the loader's story), with shared timing in `shared/lib/motion.ts` ([decision 0013](decisions/0013-motion-and-gsap-for-animation.md)). Everything stays still when the user's system asks for reduced motion.
- **Public website**: `/` is open to everyone and reads only `GET /api/v1/public/hospital` (name, contact details, address, active departments; never patient, staff or billing data). `proxy.ts` treats `/` and `/login` as public and sends everything else to login.
- **Styling**: Tailwind with the tokens; Sass only as a `.module.scss` for complex animation ([decision 0012](decisions/0012-scss-modules-for-animated-components.md)).
