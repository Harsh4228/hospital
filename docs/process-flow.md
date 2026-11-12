# Process flow

How a patient moves through the hospital, who does each step, on which screen, and what the system records. Screens are routes in the staff app (`frontend/`); every step is an API call checked against the user's permissions.

Three things are recorded everywhere:
- **Audit log** (`/settings/audit-log`): every change, and every read of a patient record, with who, when and what changed. It is append-only.
- **Numbers** from the ID formats (`/settings/id-formats`): MRN, appointment token, visit, lab order, bill, receipt, admission and indent numbers, issued inside the saving transaction.
- **Money and stock** move only inside transactions: a bill keeps the price and tax it was made with; every medicine or store item movement writes a stock ledger row against a batch.

## Roles

| Role | Typical person | Does |
| --- | --- | --- |
| Front desk | Front office, admissions desk | Registers patients, books appointments, admits, walk-in lab orders |
| Nurse | Ward and casualty nurses | Vitals, nursing notes, gives medicines, ward and store indents, emergency registration and triage |
| Doctor | Consultants | Consultation, prescriptions, orders, rounds, medication orders, discharge summary, emergency treatment and disposition |
| Billing | Cashier | Bills, payments, deposits, refunds |
| Lab | Lab technician, pathologist | Samples, results, verification (by a second person) |
| Pharmacist | Pharmacy | Medicine master, purchases, dispensing, counter sales, returns, ward indents |
| Store | Store keeper | Store items, purchases, issuing indents |
| Management | Administrator | Reports, audit log, discount approval, bill cancellation |
| Admin | IT / medical superintendent | Everything, including settings, users, transfers and discharge clearance |

A user can hold several roles and gets all their permissions.

## OPD: registration to payment

```mermaid
flowchart LR
  A[Register patient<br/>Front desk] --> B[Book or walk-in token<br/>Front desk]
  B --> C[Check in / queue]
  C --> D[Vitals<br/>Nurse]
  D --> E[Consultation<br/>Doctor]
  E -->|lab tests ordered| L[Lab order created<br/>by event]
  E -->|medicines prescribed| P[Pharmacy dispensing]
  E -->|admission advised| I[IPD admission]
  E --> F[OPD bill<br/>Billing]
  F --> G[Payment: cash, UPI, card<br/>Billing]
```

| Step | Who | Screen | What is recorded |
| --- | --- | --- | --- |
| 1. Search, then register the patient (name, gender, date of birth or age, mobile, address, emergency contact) | Front desk | `/patients/new` | Patient with a new MRN; possible duplicates shown first; audit row |
| 2. Allergies, conditions, blood group | Nurse or doctor | `/patients/[id]` | Medical history; allergies then show on the PatientBanner everywhere |
| 3. Book a slot for a later day, or add a walk-in to today's queue | Front desk | `/appointments/new`, `/appointments` | Appointment with a token number; a walk-in is checked in at once. Double booking of a slot is refused |
| 4. Check in, reschedule, cancel (with reason) or mark no-show | Front desk | `/appointments` | Status change with time and reason; audit row |
| 5. Vitals: BP, pulse, temperature, SpO2, weight | Nurse | `/patients/[id]` | Vitals with out-of-range flags; wrong entries are marked "entered in error", never deleted |
| 6. Consultation: complaints, examination, diagnosis, advice, follow-up date, medicines, lab and imaging orders | Doctor | `/opd` (queue), `/opd/consult/[appointmentId]` | OPD visit with a visit number; the appointment moves to "in consultation" then "completed" |
| 7. Complete the visit | Doctor | same | Visit locked; a diagnosis is required. Lab tests ordered become a lab order (domain event) |
| 8. Print the prescription | Doctor or front desk | `/opd/visits/[id]/print` | Read audited |
| 9. Make the OPD bill (doctor's fee plus ordered services), add or change lines while draft | Billing | `/billing` (to bill), `/billing/[id]` | Draft bill; on finalise a bill number. A discount needs a reason, and only a user with `billing.discount.approve` can finalise it |
| 10. Take payment | Billing | `/billing/[id]`, `/billing/payments` | Payment with receipt number and mode (cash, UPI, card, bank transfer, advance). Over-payment is refused |
| 11. Refund if a service is not given | Billing or management | `/billing/[id]` | Refund payment with note; the bill shows the balance |

## Lab

```mermaid
flowchart LR
  O[Order: from OPD, IPD or walk-in] --> S[Collect sample<br/>Lab]
  S --> R[Enter results<br/>Lab technician]
  R --> V[Verify<br/>Pathologist, a different person]
  V --> N[Report ready<br/>doctor notified]
  R -->|wrong value after verify| C[Correction with reason]
```

| Step | Who | Screen | What is recorded |
| --- | --- | --- | --- |
| Order tests (walk-in) | Front desk or lab | `/lab/orders/new` | Lab order number; OPD orders arrive by themselves from step 7 above |
| Collect sample | Lab | `/lab`, `/lab/orders/[id]` | Sample with time and collector |
| Enter results | Lab technician | `/lab/orders/[id]` | Each value flagged L, H, LL, HH against the reference range for the patient's age and sex |
| Verify | Pathologist (not the person who entered) | `/lab/orders/[id]` | Verified by; the ordering doctor gets a notification; abnormal results marked |
| Print report | Lab | `/lab/orders/[id]/report` | Read audited |
| Test master and ranges | Lab | `/lab/tests` | Versioned test definition |

## Pharmacy

```mermaid
flowchart LR
  PO[Purchase / GRN<br/>Pharmacist] --> B[Batches with expiry and MRP]
  RX[Prescription from OPD] --> D[Dispense<br/>Pharmacist]
  B --> D
  B --> CS[Counter sale]
  D --> BL[Draft bill in billing]
  CS --> BL
  BL --> PAY[Finalise and pay]
  CS --> RET[Return against the sale<br/>refund through billing]
  WI[Ward indent<br/>Nurse] --> WD[Dispense to ward<br/>Pharmacist] --> IPDB[Admission's running bill]
```

| Step | Who | Screen | What is recorded |
| --- | --- | --- | --- |
| Medicine master (generic name, form, strength, price, GST, reorder level) | Pharmacist | `/pharmacy/medicines` | Medicine; price changes affect new sales only |
| Purchase from a supplier (batch, expiry, quantity, cost, MRP) | Pharmacist | `/pharmacy/purchases/new` | Purchase, batches, stock ledger "in" rows |
| Dispense a prescription | Pharmacist | `/pharmacy/dispense` | Sale lines per batch, stock ledger "out" rows, a draft bill. A drug matching a recorded allergy is stopped until a reason is given. |
| Counter sale | Pharmacist | `/pharmacy/sales/new` | Sale; a bill when sold to a registered patient |
| Return | Pharmacist | `/pharmacy/sales/[id]/return` | Return within what was sold; stock back on the shelf if not expired; refund through billing |
| Ward indent from an admitted patient | Nurse asks, pharmacist dispenses | `/pharmacy/indents/new`, `/pharmacy/indents/[id]` | Indent number; charges go onto the admission's running bill |
| Stock adjustment, expiry write-off | Pharmacist | `/pharmacy/batches` | Adjustment with reason in the ledger |

## IPD: admission to discharge

```mermaid
flowchart LR
  A[Admit to a free bed<br/>Front desk] --> D[Deposit<br/>Billing]
  A --> R[Rounds and nursing notes]
  R --> M[Medication chart<br/>doctor orders, nurse gives]
  M --> WI[Ward indent to pharmacy]
  R --> T[Transfer bed]
  R --> S[Discharge summary<br/>Doctor]
  S --> FB[Final bill<br/>room charges + services + medicines - deposit]
  FB --> PAY[Pay balance<br/>Billing]
  PAY --> X[Discharge clearance<br/>bed goes to cleaning]
```

| Step | Who | Screen | What is recorded |
| --- | --- | --- | --- |
| Admit: patient, admitting doctor, department, free bed, reason, source (OPD visit, emergency or direct), deposit | Front desk | `/ipd` | Admission number; bed becomes occupied; deposit receipt; the doctor is notified |
| Bed board | Anyone with beds access | `/beds` | Free, occupied, reserved, cleaning; wards and tariffs in `/beds/setup` |
| Rounds, progress and nursing notes | Doctor, nurse | `/ipd/[id]` | Notes; a wrong note is marked in error with a reason, never deleted |
| Medication orders | Doctor | `/ipd/[id]` | Order with dose, route, frequency, start and stop |
| Give, hold or miss a dose | Nurse | `/ipd/[id]`, `/nursing/tasks` | Dose record with time; held or missed needs a reason |
| Ward indent | Nurse, pharmacist | `/pharmacy/indents` | Medicines dispensed onto the running bill |
| Transfer to another bed | Admin | `/ipd/[id]` | Old bed released, new bed occupied |
| Discharge summary | Doctor | `/ipd/[id]`, print at `/ipd/[id]/summary/print` | Final diagnosis, treatment, condition, follow-up and medicine advice |
| Final bill | Admin | `/ipd/[id]` | The running bill is finalised with a bill number; deposit applied. The billing desk cannot finalise or cancel an IPD bill |
| Pay the balance | Billing | `/billing/[id]` | Payment receipt |
| Discharge | Admin | `/ipd/[id]` | Refused while money is due unless a reason is recorded; bed moves to cleaning |

## Emergency

```mermaid
flowchart LR
  Q[Quick registration<br/>known patient or age and sex only] --> TR[Triage 1-5<br/>Nurse or doctor]
  TR --> TX[In treatment, notes<br/>Doctor]
  TX --> AD[Admit to a bed]
  TX --> DC[Discharge home]
  TX --> TF[Transfer out]
  Q --> CD[Complete details later<br/>name, phone]
```

| Step | Who | Screen | What is recorded |
| --- | --- | --- | --- |
| Register in seconds: an existing patient, or only sex and approximate age | Nurse, doctor or front desk | `/emergency/new` | Emergency case and, for an unknown person, a patient with an MRN |
| Triage level 1 (most urgent) to 5, change it as the patient changes | Nurse or doctor | `/emergency`, `/emergency/[id]` | Triage history; the board sorts by triage level |
| Treatment notes | Doctor | `/emergency/[id]` | Notes; marked in error, never deleted |
| Complete the patient's details | Front desk or nurse | `/emergency/[id]` | Patient record updated |
| Disposition: admit, discharge or transfer, with where and why | Doctor | `/emergency/[id]` | Admission (as in IPD) or the closing disposition |

## Store

```mermaid
flowchart LR
  IT[Item master<br/>Store] --> GRN[Purchase / goods receipt]
  GRN --> STK[Stock by batch and location]
  IND[Department indent<br/>Nurse or any department] --> ISS[Issue, in full or in part<br/>Store]
  STK --> ISS
```

| Step | Who | Screen | What is recorded |
| --- | --- | --- | --- |
| Items, locations, suppliers | Store | `/inventory/items`, `/inventory/locations`, `/inventory/suppliers` | Masters |
| Purchase / goods receipt | Store | `/inventory/purchases/new` | Batches and stock ledger "in" rows |
| Indent from a department | Nurse or department user | `/inventory/indents` | Indent number |
| Issue | Store | `/inventory/indents/[id]` | Stock out by batch (expired batches skipped); a partly issued indent stays open |
| Adjust, write off expired | Store | `/inventory/items/[id]` | Ledger row with reason |

## Reports and oversight

| Report | Who | Screen |
| --- | --- | --- |
| Daily summary: registrations, visits, admissions, discharges, collections | Management | `/reports/daily-summary` |
| Revenue by department and service | Management | `/reports/revenue` |
| Bed occupancy | Management | `/reports/bed-occupancy` |
| Pharmacy sales and stock | Management | `/reports/pharmacy` |
| Pending dues | Management | `/reports/pending-dues` |
| Audit log | Management, admin | `/settings/audit-log` |

Every report can be exported as CSV.

## Demo data

For development and demos, the dev database can be emptied and filled with a realistic hospital, Sanjeevani Multispeciality Hospital, Ahmedabad, made through the real API so the audit log, numbers, events, bills and stock ledger are all genuine. Never against production.

1. Back up first, for example `pg_dump -Fc -d <owner url> -f before-wipe.dump`.
2. `npm run db:wipe -- --yes` (in `backend/`): empties every table as the database owner (`MIGRATION_DATABASE_URL`), keeping the schema and migration history. The audit log's append-only triggers are skipped for that one transaction only.
3. `npm run db:seed`, then `npm run db:seed:demo`: system data, roles, the Admin login, store locations and suppliers.
4. Start the API (`npm run dev`), then `DEMO_USER_PASSWORD=... npm run db:demo-data`. It logs in as the seeded Admin (`ADMIN_EMAIL`/`ADMIN_PASSWORD`, default the `SEED_ADMIN_*` values); a first login that must change the password is changed away and back, so the Admin keeps the same password. Optional: `API_URL`, `DEMO_LOGINS_FILE`. Run it once per wipe; it creates about 22 logins, within the login rate limit of 30 per 15 minutes.

What it makes: hospital settings; 8 departments; 4 GST rates; services with HSN/SAC codes; 9 lab tests with reference ranges; 6 wards with 29 beds and bed tariffs; 20 medicines with a supplier purchase (batches); 10 store items with a goods receipt; 17 staff with logins; 40 registered patients plus 2 registered from emergency (11 with history, 7 with allergies); 16 completed OPD consultations with vitals, prescriptions and orders, a queue still waiting and one consultation under way; 20 appointments in the coming days (one rescheduled, one cancelled); OPD bills paid by cash, UPI and card, one left due; a discount approved by the administrator; a refund; OPD lab orders collected, entered and verified by a second person, with abnormal values; prescriptions dispensed, counter sales and a return; 5 admissions with deposits, notes, medication charts, a transfer and ward indents, one fully discharged; 6 emergency cases with one admitted to ICU; store indents, one issued.

Demo accounts (all use `DEMO_USER_PASSWORD`; the Admin keeps its own):

| Email | Role |
| --- | --- |
| `SEED_ADMIN_EMAIL` | Admin |
| rajesh.mehta@sanjeevani.example | Doctor, General Medicine |
| anjali.desai@sanjeevani.example | Doctor, Paediatrics |
| vikram.shah@sanjeevani.example | Doctor, Orthopaedics |
| neha.patel@sanjeevani.example | Doctor, Gynaecology |
| sameer.joshi@sanjeevani.example | Doctor, Cardiology |
| kavita.trivedi@sanjeevani.example | Doctor, Emergency |
| hemant.bhatt@sanjeevani.example | Doctor + Lab, Pathology (verifies results) |
| mary.thomas@sanjeevani.example | Nurse, ward sister |
| pooja.parmar@sanjeevani.example | Nurse |
| rekha.solanki@sanjeevani.example | Nurse, casualty |
| kiran.chauhan@sanjeevani.example | Front desk |
| mehul.rathod@sanjeevani.example | Front desk, admissions |
| darshana.vyas@sanjeevani.example | Billing, cashier |
| jignesh.prajapati@sanjeevani.example | Lab technician |
| bhavesh.modi@sanjeevani.example | Pharmacist |
| ramesh.thakor@sanjeevani.example | Store keeper |
| nirav.kapadia@sanjeevani.example | Management + Billing, administrator (approves discounts) |
