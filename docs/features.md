# Hospital feature list

v1 (the first version) needs about 12 modules to run a small to mid-size hospital day to day: patients, appointments, staff, OPD, IPD, wards and beds, pharmacy, lab, billing, basic inventory, reports, and roles and access.

- **v1**: must-have for the first version. Without it, staff fall back to paper for that task.
- **Later**: valuable, but the hospital can operate without it at launch. Do not build Later items unless asked.

Assumes a single hospital (one branch) and a staff web app; a patient portal comes later. Design for multi-branch and country compliance from day one (`branch_id` on every table), but don't build them yet.

## Module map

Same name on both sides: `frontend/features/<module>` and `backend/src/modules/<module>`.

| Module | Folder name | Owns these tables | Build phase |
|---|---|---|---|
| Roles and access | `auth` | users, roles, permissions | 1 |
| Admin and settings | `settings` | hospital, branches, departments, services | 1 |
| Audit | `audit` (backend `src/audit`) | audit_log | 1 |
| Patients | `patients` | patients, documents, vitals | 2 |
| Doctors and staff | `staff` | staff, schedules | 2 |
| Appointments | `appointments` | appointments, queue tokens | 3 |
| OPD | `opd` | visits, prescriptions | 3 |
| Billing | `billing` | bills, bill items, payments, deposits | 3 |
| Lab | `lab` | tests, orders, samples, results | 4 |
| Pharmacy | `pharmacy` | medicines, batches, sales, purchases | 4 |
| Wards and beds | `beds` | wards, rooms, beds | 5 |
| IPD | `ipd` | admissions, notes, med charts, discharges | 5 |
| Emergency and nursing | `emergency` | emergency cases, triage, nurse tasks | 5 |
| Inventory | `inventory` | items, stock, indents, suppliers | 6 |
| Reports | `reports` | none (reads via other modules' services or read views) | 6 |
| Notifications | `notifications` | notifications, outbound messages | 6 |
| Front desk | `frontdesk` | visitor passes | + |
| ICU | `icu` | hourly flowsheet entries | + |
| Nursing | `nursing` | SBAR shift handovers, intake/output chart | + |
| Operation theatre | `ot` | theatres, surgery bookings, safety checklist, operation notes, addenda | + |
| CSSD | `cssd` | instrument sets, steriliser cycles, issue and recall | + |
| Radiology | `radiology` | imaging orders, reports, addenda, PACS link | + |
| Blood bank | `bloodbank` | donors, donations, bags per component, requests, cross-match | + |
| EMR | `emr` | longitudinal clinical summary, problem list | + |
| Specialty clinics | `specialty` | antenatal care, dialysis sessions, physiotherapy plans | + |
| Insurance & TPA | `insurance` | payers, patient policies, pre-authorisations, claims | + |
| Accounts | `accounts` | chart of accounts, ledgers, vouchers, trial balance, day-end posting | + |
| HR & payroll | `hr` | shifts, duty roster, attendance, leave, credentials, payroll | + |
| Housekeeping | `housekeeping` | checklists, cleaning requests, discharge bed release | + |
| Diet & kitchen | `diet` | diet types, inpatient diet orders, ward meal list | + |
| Ambulance | `ambulance` | fleet, crew, dispatch trips | + |
| Assets | `assets` | biomedical register, PM schedules, breakdowns, calibration | + |
| Mortuary | `mortuary` | cold chambers, body register, release | + |
| Patient relations (CRM) | `crm` | enquiries, follow-ups, campaigns, referral sources, complaints | + |
| Quality (NABH) | `quality` | incidents (RCA/CAPA), quality indicators, audits | + |
| MIS | `mis` | none (aggregated executive KPIs, doctor and disease metrics) | + |
| AI helpers | `ai` | usage telemetry (no prompts or drafts stored) | + |
| System admin | `sysadmin` | announcements, backup/restore log, runtime status | + |
| Interactive guide (frontend) | `guide` | `/guide` (`/docs`): walkthroughs, all 39 modules, roles, Playwright screenshots | + |

## Build order

1. **Foundation**: login, roles and permissions, hospital settings, master data (departments, services, prices), audit log.
2. **Patients and staff**: patient registration and search, staff profiles, doctor schedules.
3. **OPD flow**: appointments and queue, consultation and e-prescription, OPD billing. A clinic can go live after this phase.
4. **Lab and pharmacy**: test orders and reports, medicine stock and dispensing, linked to OPD.
5. **IPD flow**: wards and bed board, admission, rounds and nursing notes, running bill, discharge summary, final bill. The hospital can go live end to end after this phase.
6. **Store and reports**: central inventory, daily reports, collections and occupancy.
7. **Later additions**: insurance/TPA, OT and ICU, patient portal and SMS/WhatsApp, HR and payroll, radiology/PACS, integrations, multi-branch.

---

## 1. Patient registration and records (`patients`)

Every other module hangs off the patient record, so this is built first.

| Feature | Priority | Main users |
|---|---|---|
| Register new patient (name, age/DOB, gender, phone, address, ID proof, emergency contact) | v1 (built) | Front desk |
| Unique patient ID (UHID / MRN) with printable card or barcode | v1 (built) | Front desk |
| Search patient by name, phone, or ID; duplicate check | v1 (built) | All staff |
| Medical history: allergies, chronic conditions, past surgeries, blood group | v1 (built) | Doctors, nurses |
| Visit history (all OPD, IPD, lab, pharmacy events on one timeline) | v1 | Doctors |
| Vitals recording (BP, pulse, temperature, weight, SpO2) | v1 (built) | Nurses |
| Upload documents (old reports, scans, consent forms) | v1 (built) | Front desk, doctors |
| Consent forms: signed on screen or a scanned form, with witness, language and withdrawal | v1 (built) | Front desk, doctors, nurses |
| Family / guardian linking | Later | Front desk |
| Merge duplicate records (decision 0020) | v1 (built) | Admin |
| National health ID link (e.g. ABHA in India) | Later | Front desk |

## 2. Appointments and scheduling (`appointments`)

| Feature | Priority | Main users |
|---|---|---|
| Book appointment by doctor, department, date and time slot | v1 (built) | Front desk |
| Doctor availability and slot setup (working hours, slot length, leave) | v1 (built) | Admin, doctors |
| Walk-in token / queue number | v1 (built) | Front desk |
| Reschedule and cancel | v1 (built) | Front desk |
| Daily appointment list per doctor | v1 (built) | Doctors |
| Check-in and live queue status (waiting, in consultation, done) | v1 (built) | Front desk, doctors |
| SMS / WhatsApp confirmation and reminders (outbox; sent once a provider is set, decision 0021) | v1 (built) | System |
| Online self-booking by patients | Later | Patients |
| Queue display screen in the waiting area (first name and last initial only) | v1 (built) | Front desk |
| Teleconsultation (video visits): video-call appointments with a link (pasted, or a Jitsi room) | v1 (built) | Doctors, patients |
| Follow-up scheduling suggested by doctor | Later | Doctors |

## 3. Doctors and staff (`staff`)

| Feature | Priority | Main users |
|---|---|---|
| Staff profiles (doctors, nurses, technicians, admin, pharmacists) | v1 (built) | Admin, HR |
| Departments and specialties | v1 (built) | Admin |
| Doctor consultation fees per visit type | v1 (built) | Admin |
| Login account per staff member, linked to a role | v1 (built) | Admin |
| Duty roster and shift scheduling | Later | HR, nursing head |
| Attendance and leave management | Later | HR |
| Payroll and salary slips | Later | HR, accounts |
| Doctor revenue share / commission calculation | Later | Accounts |
| ABDM IDs stored for later linking: HPR ID on staff, HFR ID on the hospital profile | v1 (built) | Admin |
| Credentials and license expiry tracking | Later | HR |

## 4. OPD, outpatient consultation (`opd`)

| Feature | Priority | Main users |
|---|---|---|
| Consultation screen: complaints, examination notes, diagnosis | v1 (built) | Doctors |
| E-prescription (medicine, dose, frequency, duration) with print | v1 (built) | Doctors |
| Order lab tests and imaging from the consultation | v1 (built) | Doctors |
| Send prescription straight to pharmacy | v1 (built) | Doctors, pharmacy |
| Advise admission (hands off to IPD) | v1 (built) | Doctors |
| OPD bill generated from the visit | v1 (built) | Front desk |
| Prescription templates and favourite medicines | Later | Doctors |
| ICD-10 diagnosis codes | Later | Doctors |
| Drug interaction and allergy alerts | Later | Doctors |
| Referral to another doctor or department | Later | Doctors |

## 5. IPD, admission to discharge (`ipd`)

| Feature | Priority | Main users |
|---|---|---|
| Admission form: admitting doctor, reason, ward/bed, advance deposit | v1 (built) | Front desk |
| Daily doctor rounds notes and progress notes | v1 (built) | Doctors |
| Medication orders and administration chart (who gave what, when) | v1 (built) | Doctors, nurses |
| Nursing notes and vitals chart | v1 (built) | Nurses |
| Running bill: room charges, medicines, tests, procedures added automatically | v1 (built: room charges by day, services, and medicines dispensed against ward indents go on the stay's running bill, which only discharge can finalise) | Billing |
| Bed transfer between wards | v1 (built) | Nurses, front desk |
| Discharge summary (diagnosis, treatment, medicines, follow-up) with print | v1 (built) | Doctors |
| Final bill and discharge clearance (deposit applied; an unpaid balance needs a recorded reason) | v1 (built) | Billing |
| Diet orders to kitchen | Later | Nurses, dietitian |
| Death / LAMA / referral-out records | Later | Doctors |
| Birth records | Later | Doctors |

## 6. Wards and beds (`beds`)

| Feature | Priority | Main users |
|---|---|---|
| Set up wards, rooms, and beds with type (general, semi-private, private, ICU) | v1 (built) | Admin |
| Room charges per bed type per day | v1 (built) | Admin |
| Live bed board: free, occupied, reserved, under cleaning | v1 (built) | Front desk, nurses |
| Assign and release beds on admission, transfer, discharge | v1 (built) | Front desk |
| Bed reservation for planned admissions | Later | Front desk |
| Housekeeping requests and cleaning status | Later | Housekeeping |
| Occupancy history and trends | Later | Management |

## 7. Emergency, operation theatre, and nursing (`emergency`)

A basic emergency flow belongs in v1; full OT and ICU tooling can come later.

| Feature | Priority | Main users |
|---|---|---|
| Quick emergency registration (minimal details, fill the rest later) | v1 (built) | Emergency desk |
| Triage level and emergency case notes | v1 (built) | Emergency doctors |
| Nurse task list per shift (meds due, vitals due) | v1 (built) | Nurses |
| Shift handover (SBAR) per patient, acknowledged by the receiving nurse | v1 (built, `nursing` module: one per admission per shift, editable by the writer until acknowledged, ward list shows which patients still need this shift's handover) | Nurses |
| Intake/output chart with 24-hour balance | v1 (built, `nursing` module: intake oral/IV/tube, output urine/drain/vomit/stool, totals by route, entries marked entered in error) | Nurses |
| Medico-legal case (MLC) flag and police intimation details | v1 (built: MLC number, never removed only marked in error, police intimations with FIR number later, MLC register, printable intimation) | Emergency doctors |
| OT scheduling (theatre, surgeon, anaesthetist, date) | v1 (built, `ot` module: day schedule per theatre, no overlapping bookings, admission linked automatically, cancel with reason) | OT coordinator |
| Pre-op checklist, surgery notes, anaesthesia record | v1 (built: WHO sign in / time out / sign out ticked in order, notes required to complete, locked after completion with addenda) | Surgeons |
| OT consumables and implants charged to bill | Later | OT staff |
| ICU charting (hourly vitals, ventilator settings) | v1 (built, `icu` module: flowsheet by day, MAP computed, out-of-range readings flagged Low/High, entries marked entered in error) | ICU nurses |
| Ambulance booking and tracking | Later | Front desk |
| Blood bank (donors, stock, cross-match, issue) | v1 (built, `bloodbank` module: donor eligibility, bags per component with expiry and screening, requests, cross-match, issue, reactions; issue not yet charged to the bill) | Blood bank |

## 8. Pharmacy (`pharmacy`)

| Feature | Priority | Main users |
|---|---|---|
| Medicine master (name, generic, form, strength, price, tax) | v1 (built) | Pharmacist |
| Stock with batch number and expiry date | v1 (built) | Pharmacist |
| Dispense against doctor's prescription (OPD) and ward indent (IPD) | v1 (built: OPD prescriptions and ward indents raised from the admission, both with the drug-allergy check) | Pharmacist |
| Walk-in counter sale with bill | v1 (built) | Pharmacist |
| Low-stock and near-expiry alerts | v1 (built) | Pharmacist |
| Returns from patients and wards | v1 (built for patient returns against a sale, capped at what is left to return; and ward returns against a dispensed indent) | Pharmacist |
| Purchase from suppliers (goods received note) | v1 (built) | Pharmacist |
| Barcode scanning | Later | Pharmacist |
| Substitute / generic suggestions | Later | Pharmacist |
| Narcotic and controlled drug register | v1 (built: Schedule H/H1/X/NDPS flag, running balance per batch on every stock change, prescriber reg. no. on dispense, witness for wastage, printable register) | Pharmacist |
| Return expired stock to supplier | v1 (built: draft, sent (takes stock), credited; expiry report 30/60/90 days at cost; generic substitutes in the dispense dialog) | Pharmacist |
| CSSD: instrument sets, sterilisation cycles, issue and return (`cssd`) | v1 (built: chemical and biological indicators, a failed indicator recalls the whole load and alerts CSSD staff, sterile-until date, expired sets cannot be issued) | CSSD staff |

## 9. Laboratory and radiology (`lab`)

| Feature | Priority | Main users |
|---|---|---|
| Test master: test name, price, sample type, normal ranges | v1 (built) | Lab admin |
| Receive test orders from OPD, IPD, or walk-in | v1 (built) | Lab staff |
| Sample collection with sample ID / barcode label | v1 (built) | Lab staff |
| Result entry with abnormal values highlighted | v1 (built) | Lab technician |
| Verify and approve results before release | v1 (built) | Pathologist |
| Printable report with hospital header and signature | v1 (built) | Lab staff |
| Results visible to the ordering doctor | v1 (built) | Doctors |
| Test packages / panels (e.g. full body checkup), one package price from the service master | v1 (built) | Lab admin |
| Direct import from lab machines (analyzer interface) | Later | Lab staff |
| Radiology orders and report writing (X-ray, CT, MRI, USG) | v1 (built, `radiology` module: worklist, draft report, verify by a second person, addenda; inpatient studies not yet charged to the running bill) | Radiologists |
| Image viewing via PACS / DICOM | v1 (built as a viewer link: `PACS_VIEWER_URL` with the accession number; no image storage of our own) | Radiologists |
| Outsourced test tracking: outside lab, sent, expected and received times, their reference; worklist filter for outsourced and overdue (report upload not yet) | v1 (built) | Lab staff |

## 10. Billing, payments, and insurance (`billing`)

| Feature | Priority | Main users |
|---|---|---|
| Service / charge master (consultation, procedures, room, tests) | v1 (built) | Admin |
| Bills from the service master, draft then final with a bill number; IPD running bill | v1 (built) | Billing |
| Payment modes: cash, card, UPI, bank transfer, cheque | v1 (built) | Billing |
| Advance deposits and refunds | v1 (built) | Billing |
| Discounts with approval and reason | v1 (built) | Billing, admin |
| Receipts and invoices with tax (e.g. GST) | v1 (built, with print and GST summary; HSN/SAC codes not yet) | Billing |
| Daily cash collection / shift closing report | v1 (built) | Billing, accounts |
| Insurance / TPA: policy details, pre-authorization, claim tracking | Later | Insurance desk |
| Tariffs (rate lists) by patient category, chosen on the bill with a reason when different | v1 (built) | Billing, admin |
| Corporate and government scheme billing: corporate clients with credit terms, payer share on the bill | v1 (built) | Billing |
| Credit notes on a final bill, with a reason | v1 (built) | Billing |
| Package billing (fixed-price surgeries) | v1 (backend built: package master, apply/remove on a draft bill, included services at zero up to the quantity within validity; screens not built yet) | Billing |
| Online payment links | Later (table and PAYMENT_GATEWAY_ENABLED switch ready; service and screens not built) | Patients |
| Export to accounting software (Tally, QuickBooks) | Later | Accounts |

## 11. Inventory and procurement, non-pharmacy (`inventory`)

Covers consumables, surgical items, linen, and equipment held outside the pharmacy.

| Feature | Priority | Main users |
|---|---|---|
| Item master and central store stock (consumables, surgical instruments, linen, equipment; stock by batch with expiry, issued first-expiry-first) | v1 (built) | Store keeper |
| Indent from departments and issue from store (part issues, cancel) | v1 (built) | Store keeper, nurses |
| Supplier list and purchase entry (goods received notes) | v1 (built) | Store keeper |
| Reorder level alerts (low-stock filter and staff home card) | v1 (built) | Store keeper |
| Store overview: stock value by category, what to order (suggested quantity, preferred supplier, estimated cost), expired and expiring batches | v1 (built) | Store keeper, management |
| Storage locations (rooms, racks) per batch, and a list of every batch by expiry and location | v1 (built) | Store keeper |
| Stock adjustments: add, remove and count corrections with a reason, write off expired batches, remove an item (history kept) | v1 (built) | Store keeper |
| Purchase orders with approval workflow | Later | Purchase, admin |
| Sub-stores per department | Later | Store keeper |
| Equipment / asset register and maintenance schedule | Later | Biomedical |
| Scheduled stock-take sheets (count lists by location, approval of large differences) | Later | Store keeper |

## 12. Reports and dashboards (`reports`)

| Feature | Priority | Main users |
|---|---|---|
| Daily summary: OPD visits, admissions, discharges, collections | v1 (built) | Management |
| Revenue by department, doctor, and service | v1 (built) | Management, accounts |
| Bed occupancy now | v1 (built) | Management |
| Pharmacy sales and stock value | v1 (built) | Pharmacist, accounts |
| Pending dues / outstanding bills | v1 (built) | Accounts |
| Export any report to Excel / PDF | v1 (built: Excel export; PDF from the print page) | All managers |
| Management dashboard with charts and trends | Later | Management |
| Disease / diagnosis statistics | Later | Medical director |
| Government statutory reports | Later | Admin |
| Doctor performance (patients seen, revenue, waiting time) | Later | Management |

## 13. Roles, access, security, and audit (`auth`, `audit`)

Health data is sensitive, so access control is part of v1, not an add-on.

| Feature | Priority | Main users |
|---|---|---|
| Secure login with password rules | v1 (built) | All staff |
| Roles: System admin (locked, everything), Hospital admin (everything except system status and backups; edits every other role), Doctor, Nurse, Front desk, Billing, Pharmacist, Lab, Store, Management and the department roles. Each role gets only the permissions its job needs. `npm run db:reset-roles` writes the default bundles into the database | v1 (built) | Admin |
| Permissions per role (who can view, create, edit, delete, approve) | v1 (built) | Admin |
| Audit log: who viewed or changed which record, and when | v1 (built) | Admin |
| Automatic logout on inactivity | v1 (built) | System |
| Daily automated backups | v1 (partly built: backup log, last-backup and restore-test checks with a 24-hour warning on System status; the backups themselves run outside the app) | IT |
| System status: versions, database, migrations, service switches (`sysadmin`) | v1 (built) | IT |
| Announcements and planned-maintenance banners for staff, by role (`sysadmin`) | v1 (built) | Admin, IT |
| Data encrypted in transit (HTTPS) and at rest | v1 | IT |
| Two-factor login | Later | All staff |
| Custom roles built by admin | Later | Admin |
| Break-the-glass emergency access with reason logged | Later | Doctors |

## 14. Notifications and patient portal (`notifications`)

| Feature | Priority | Main users |
|---|---|---|
| In-app alerts for staff (new lab result, critical value, low stock, new admission) | v1 (built) | Staff |
| SMS / WhatsApp / email: appointment messages through an outbox with resend (decision 0021); bill and report messages | v1 (appointments built) | Patients |
| Shared link for the patient: their bills, receipts, what is due and appointments, read-only (decision 0016) | v1 (built) | Patients, front desk |
| Patient portal or mobile app: book visits, view reports, prescriptions, bills, pay online | Later | Patients |
| Feedback and complaint collection | Later | Patients, admin |
| Doctor mobile app (today's list, results, rounds) | Later | Doctors |

## 14a. Front desk (`frontdesk`)

| Feature | Priority | Main users |
|---|---|---|
| Enquiry desk: where a patient is now (ward and bed, Emergency, today's OPD token), no clinical detail | v1 (built) | Front desk |
| Free beds by ward and doctors in today | v1 (built) | Front desk |
| Visitor and attendant passes with a QR, check in and out, at most two live per patient | v1 (built) | Front desk, security |

## 15. Admin, settings, integrations, and compliance (`settings`)

| Feature | Priority | Main users |
|---|---|---|
| Hospital profile: name, logo, address, tax number (used on all prints) | v1 (built; OPD, lab and pharmacy prints do not show the logo yet) | Admin |
| Master data setup: departments, services, prices, taxes, ID formats | v1 (built) | Admin |
| Print templates for bills, prescriptions, reports, discharge summary | v1 (built as fixed print pages; not editable by the admin) | Admin |
| Multi-branch support (one system, several hospitals or clinics) | Later | Admin |
| Multi-language interface | Later | All |
| Health data standards: HL7 / FHIR for exchanging records | Later | IT |
| Country compliance: e.g. ABDM (India), HIPAA (US), GDPR (EU) | Later, but design for it from day one | Admin, IT |
| Payment gateway, SMS gateway, and WhatsApp integrations | Later | IT |
| Data import from an old system or spreadsheets | Later | IT |

## Open questions

- [ ] Which country is the hospital in? This decides tax, insurance, and compliance rules.
- [ ] Roughly how many beds and daily OPD patients?
- [ ] One hospital or several branches?
- [ ] Web app only, or mobile apps too for v1?
