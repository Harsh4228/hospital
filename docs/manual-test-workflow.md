# Manual test workflow

Walk through this top to bottom, one section at a time. Tick each box when the screen behaves as described. When something fails, write down the section number, the step, what you saw, and the screen address. That note is enough for a fix.

Source of the flows: `docs/process-flow.md`. Routes below come from that file and were not re-checked against the running app, so a missing route is itself a finding.

Run the app first (`backend`: `npm run dev`, `frontend`: `npm run dev`), then open http://localhost:3100.

## How to test each step

For every step check four things:
1. **It works:** the action succeeds and the screen updates.
2. **It is recorded:** the number (MRN, token, visit, bill, receipt) appears and the change shows in the audit log (`/settings/audit-log`).
3. **It is guarded:** a role without access cannot open or use it.
4. **It is navigable:** the Back button is beside the page title and goes to the previous page.

Use a different browser profile (or a private window) per role so you can stay logged in as two people at once.

---

## 0. Setup (one time, as Admin)

Log in as `admin@hospita.local`.

| # | Step | Screen | Expect |
|---|---|---|---|
| 0.1 | [ ] Open Hospital profile, check name, address, registration details | `/settings/hospital` | Saves; shows on prints |
| 0.2 | [ ] Add departments (General medicine, ENT, Paediatrics, Pharmacy, Lab) | `/settings/departments` | Listed, active |
| 0.3 | [ ] Add taxes (for example GST 0%, 5%, 12%) | `/settings/taxes` | Listed |
| 0.4 | [ ] Add services: OPD consultation, a lab test fee, a procedure | `/settings/services` | Price and tax saved |
| 0.5 | [ ] Check ID formats for MRN, token, visit, bill, receipt, admission | `/settings/id-formats` | Preview shows a sample number |
| 0.6 | [ ] Create wards, rooms and beds with a daily tariff | `/beds/setup` | Beds appear on the bed board |
| 0.7 | [ ] Add lab tests with reference ranges (for example haemoglobin, blood sugar) | `/lab/tests` | Listed |
| 0.8 | [ ] Add medicines (generic name, strength, price, GST, reorder level) | `/pharmacy/medicines` | Listed |
| 0.9 | [ ] Add one store item, a supplier and a location | `/inventory/items`, `/inventory/suppliers`, `/inventory/locations` | Listed |
| 0.10 | [ ] Open Roles and look at what each role can do | `/settings/roles` | Role list and permissions load |

## 1. Staff and logins (the merged Staff and Users screen)

Users are now managed from the staff profile. The sidebar has no Users entry.

| # | Step | Screen | Expect |
|---|---|---|---|
| 1.1 | [ ] Add a staff member: type Doctor, name, department, specialty, registration number | `/staff` | Opens the new profile |
| 1.2 | [ ] On the profile, create a login for them with a role (Doctor) | `/staff/[id]` | Temporary password shown once; copy it |
| 1.3 | [ ] Repeat for: front desk, nurse, billing, lab technician, pharmacist, store, management | `/staff` | Each has a login and a role |
| 1.4 | [ ] On a profile, check the **Login and access** section: roles, reset password, sessions, deactivate | `/staff/[id]` | All controls present and working |
| 1.5 | [ ] Deactivate one staff member and tick "also deactivate login" | `/staff/[id]` | They cannot log in afterwards |
| 1.6 | [ ] Reactivate them | `/staff/[id]` | Staff active again; login must be reactivated under Login and access |
| 1.7 | [ ] Doctor profile: set consultation fees (new and follow-up) | `/staff/[id]` | Saved |
| 1.8 | [ ] Doctor profile: set a weekly schedule that includes **today's weekday**, for example 09:00 to 13:00, 15-minute slots | `/staff/[id]` | Saved. Without a session for today the booking page says "Not working this day" |
| 1.9 | [ ] Add leave for a doctor and check it blocks booking on those dates | `/staff/[id]`, `/appointments/new` | Shows "On leave" |
| 1.10 | [ ] Log in once as each new user. First login must force a new password | `/login`, `/change-password` | Password change required, then the dashboard opens |
| 1.11 | [ ] Check the sidebar for each role shows only what that role may use | sidebar | No unrelated modules |
| 1.12 | [ ] As HR, create a staff member and their login | `/staff` | Works (HR can now create logins); HR cannot reset passwords |

## 2. Front desk: register, book, queue

Log in as **Front desk**.

| # | Step | Screen | Expect |
|---|---|---|---|
| 2.1 | [ ] Search for a name that does not exist | `/patients` | No match |
| 2.2 | [ ] Register a new patient: name, gender, date of birth or age, mobile, address, emergency contact | `/patients/new` | New MRN; patient page opens |
| 2.3 | [ ] Register the same name and mobile again | `/patients/new` | Possible duplicate warning appears first |
| 2.4 | [ ] Print the patient card | patient page | Card with MRN and barcode |
| 2.5 | [ ] Book a scheduled appointment with the doctor from 1.8 | `/appointments/new` | Pick a free slot; token number issued |
| 2.6 | [ ] Try to book the same slot again | `/appointments/new` | Refused (double booking) |
| 2.7 | [ ] Add a walk-in for today | `/appointments/new` | Checked in at once; token in today's queue |
| 2.8 | [ ] Check in a scheduled patient | `/appointments` | Status becomes checked in |
| 2.9 | [ ] Reschedule one, cancel one (with reason), mark one no-show | `/appointments` | Status and reason recorded |
| 2.10 | [ ] Open the waiting-room screen | `/queue-display` | Token numbers show; no Back button on this full-screen page (by design) |
| 2.11 | [ ] Enquiry desk: free beds, doctors on duty | `/frontdesk` | Matches the bed board and schedules |
| 2.12 | [ ] Issue a visitor pass for an admitted patient (after section 6) | `/frontdesk/visitors` | Pass with QR |

## 3. Nurse: vitals and history

Log in as **Nurse**.

| # | Step | Screen | Expect |
|---|---|---|---|
| 3.1 | [ ] Open the patient, add allergies, conditions, blood group | `/patients/[id]` | Allergies show on the patient banner on every screen |
| 3.2 | [ ] Record vitals: BP, pulse, temperature, SpO2, weight | `/patients/[id]` | Out-of-range values flagged |
| 3.3 | [ ] Mark one vitals entry "entered in error" | `/patients/[id]` | Struck through with reason; not deleted |
| 3.4 | [ ] Add a consent on the patient | `/patients/[id]` | Saved with witness and language |

## 4. Doctor: consultation (OPD)

Log in as **Doctor**.

| # | Step | Screen | Expect |
|---|---|---|---|
| 4.1 | [ ] Open the OPD queue | `/opd` | The checked-in patients for this doctor |
| 4.2 | [ ] Start the consultation: complaints, examination, diagnosis, advice, follow-up date | `/opd/consult/[appointmentId]` | Appointment moves to in consultation |
| 4.3 | [ ] Add medicines to the prescription | same | Lines saved; an allergy match warns |
| 4.4 | [ ] Order a lab test and an imaging study | same | Listed as orders |
| 4.5 | [ ] Try to complete without a diagnosis | same | Refused |
| 4.6 | [ ] Complete the visit with a diagnosis | same | Visit locked; visit number; lab order created automatically |
| 4.7 | [ ] Print the prescription | `/opd/visits/[id]/print` | Doctor name, registration number, medicines |
| 4.8 | [ ] Open the patient's clinical summary | `/emr/[patientId]` | Allergies, problems, visits, vitals, results |
| 4.9 | [ ] Add a problem to the problem list | `/emr/[patientId]` | Saved; mark one entered in error |

## 5. Billing: OPD bill and payment

Log in as **Billing**.

| # | Step | Screen | Expect |
|---|---|---|---|
| 5.1 | [ ] Find the completed visit in "to bill" | `/billing` | Visit listed |
| 5.2 | [ ] Create the OPD bill: doctor fee plus ordered services | `/billing/[id]` | Draft bill with lines |
| 5.3 | [ ] Add and remove a line while draft | same | Totals update |
| 5.4 | [ ] Add a discount without a reason | same | Refused |
| 5.5 | [ ] Add a discount with a reason, try to finalise as Billing | same | Needs a user with discount approval (Management or Admin) |
| 5.6 | [ ] Finalise (without discount, or after approval) | same | Bill number issued; the bill can no longer be edited |
| 5.7 | [ ] Take partial payment by cash, then the rest by UPI | same | Receipt numbers; status partly paid then paid |
| 5.8 | [ ] Try to overpay | same | Refused |
| 5.9 | [ ] Refund a service not given, with a note | same | Refund recorded; balance updated |
| 5.10 | [ ] Open receipts and the day's collection | `/billing/payments` | Totals match what you entered |
| 5.11 | [ ] Cancel a bill as Management | `/billing/[id]` | Needs approval permission; reason recorded |

## 6. Lab

| # | Step | Screen | Role | Expect |
|---|---|---|---|---|
| 6.1 | [ ] See the lab order created from the OPD visit | `/lab` | Lab | Order with its number |
| 6.2 | [ ] Create a walk-in lab order | `/lab/orders/new` | Front desk or lab | New order number |
| 6.3 | [ ] Collect the sample | `/lab/orders/[id]` | Lab | Time and collector recorded |
| 6.4 | [ ] Enter results, one inside range and one outside | same | Lab technician | Flags L, H, LL or HH against the range |
| 6.5 | [ ] Try to verify as the same person who entered | same | Lab technician | Refused |
| 6.6 | [ ] Verify as a second person | same | Pathologist | Verified by shown; the doctor is notified |
| 6.7 | [ ] Correct a wrong value after verifying, with a reason | same | Pathologist | Correction recorded |
| 6.8 | [ ] Print the report | `/lab/orders/[id]/report` | Lab | Report with ranges |
| 6.9 | [ ] Send a test to an outside lab and receive it back | `/lab/orders/[id]` | Lab | Outsourced status tracked |

## 7. Pharmacy

Log in as **Pharmacist**.

| # | Step | Screen | Expect |
|---|---|---|---|
| 7.1 | [ ] Record a purchase: batch, expiry, quantity, cost, MRP | `/pharmacy/purchases/new` | Batches and stock increase |
| 7.2 | [ ] Dispense the prescription from 4.3 | `/pharmacy/dispense` | Batch picked, stock reduced, draft bill created |
| 7.3 | [ ] Dispense a drug that matches the recorded allergy | `/pharmacy/dispense` | Stopped until a reason is given |
| 7.4 | [ ] Counter sale to a registered patient | `/pharmacy/sales/new` | Sale, with a bill for the patient |
| 7.5 | [ ] Return part of a sale | `/pharmacy/sales/[id]/return` | Return limited to what was sold; refund via billing |
| 7.6 | [ ] Check batches and the expiry report | `/pharmacy/batches`, `/pharmacy/expiry` | Near-expiry batches listed |
| 7.7 | [ ] Write off an expired batch | `/pharmacy/batches` | Ledger row with a reason |
| 7.8 | [ ] Controlled drugs register | `/pharmacy/register` | Entries for scheduled drugs |
| 7.9 | [ ] Open the Medicines page, change a price | `/pharmacy/medicines` | Only new sales use the new price |

## 8. IPD: admission to discharge

| # | Step | Screen | Role | Expect |
|---|---|---|---|---|
| 8.1 | [ ] Admit a patient to a free bed with a deposit | `/ipd` | Front desk | Admission number; bed occupied; receipt; doctor notified |
| 8.2 | [ ] Check the bed board | `/beds` | Anyone | Bed shows occupied |
| 8.3 | [ ] Add a progress note and a nursing note | `/ipd/[id]` | Doctor, nurse | Notes saved; mark one in error |
| 8.4 | [ ] Order a medicine with dose, route, frequency | `/ipd/[id]` | Doctor | Order on the chart |
| 8.5 | [ ] Give one dose, hold one (reason), miss one (reason) | `/ipd/[id]`, `/nursing/tasks` | Nurse | Dose records with time; reasons required |
| 8.6 | [ ] Raise a ward indent for the patient | `/pharmacy/indents/new` | Nurse | Indent number |
| 8.7 | [ ] Dispense the indent | `/pharmacy/indents/[id]` | Pharmacist | Charges go onto the running bill |
| 8.8 | [ ] Record intake and output; shift handover | `/nursing/intake-output`, `/nursing/handover` | Nurse | Saved |
| 8.9 | [ ] Transfer to another bed | `/ipd/[id]` | Admin | Old bed released, new bed occupied |
| 8.10 | [ ] Write the discharge summary and print it | `/ipd/[id]`, `/ipd/[id]/summary/print` | Doctor | Summary prints |
| 8.11 | [ ] Finalise the bill | `/ipd/[id]` | Admin | Room charges, services, medicines, minus deposit; billing cannot finalise this one |
| 8.12 | [ ] Try to discharge with money due and no reason | `/ipd/[id]` | Admin | Refused |
| 8.13 | [ ] Pay the balance | `/billing/[id]` | Billing | Receipt |
| 8.14 | [ ] Discharge | `/ipd/[id]` | Admin | Bed moves to cleaning |
| 8.15 | [ ] Clean the bed | `/housekeeping` | Housekeeping | Bed becomes free again |

## 9. Emergency

| # | Step | Screen | Role | Expect |
|---|---|---|---|---|
| 9.1 | [ ] Register an unknown patient with only sex and approximate age | `/emergency/new` | Nurse | Case and a patient with an MRN |
| 9.2 | [ ] Set triage level 1 to 5 and change it | `/emergency` | Nurse | Board sorts by level; history kept |
| 9.3 | [ ] Add treatment notes | `/emergency/[id]` | Doctor | Notes saved |
| 9.4 | [ ] Complete name and phone later | `/emergency/[id]` | Front desk | Patient record updated |
| 9.5 | [ ] Flag a medico-legal case | `/emergency/mlc` | Doctor | Listed in the MLC register |
| 9.6 | [ ] Disposition: admit, discharge or transfer | `/emergency/[id]` | Doctor | Admission created (as section 8) or case closed |

## 10. Store, stock and support

| # | Step | Screen | Role | Expect |
|---|---|---|---|---|
| 10.1 | [ ] Goods received into stock | `/inventory/purchases/new` | Store | Batches and ledger rows |
| 10.2 | [ ] Create a purchase order | `/inventory/purchase-orders` | Store | PO listed |
| 10.3 | [ ] Raise a department indent | `/inventory/indents` | Nurse | Indent number |
| 10.4 | [ ] Issue it in part, then the rest | `/inventory/indents/[id]` | Store | Expired batches skipped; open until fully issued |
| 10.5 | [ ] Adjust stock and write off an expired item | `/inventory/items/[id]` | Store | Ledger row with reason |
| 10.6 | [ ] Assets: report a breakdown | `/assets/breakdowns` | Anyone | Ticket created |

## 11. Other clinical flows (quick pass)

Do these once each if you use the module.

- [ ] **ICU:** hourly vitals `/icu`
- [ ] **Theatre:** book a surgery, complete the WHO checklist, write the operation note `/ot`
- [ ] **Radiology:** order, report, second-person verify `/radiology`
- [ ] **Blood bank:** add donor, record donation, cross-match and issue `/bloodbank`
- [ ] **Specialty:** antenatal visit, dialysis session, physiotherapy plan `/specialty`
- [ ] **Diet:** order a diet, mark meals served `/diet/kitchen`
- [ ] **Ambulance:** book a trip, dispatch, complete `/ambulance`
- [ ] **Mortuary:** admit a body, release `/mortuary`

## 12. Money, insurance and accounts

- [ ] **Insurance:** add an insurer, a patient policy, a pre-authorisation, a claim `/insurance/*`
- [ ] **Accounts:** chart of accounts, a voucher, day-end posting, trial balance `/accounts/*`
- [ ] **Day-end:** run day-end posting and compare the total with the receipts in 5.10

## 13. HR

| # | Step | Screen | Expect |
|---|---|---|---|
| 13.1 | [ ] Add shifts, for example Morning 08:00 to 14:00 | `/hr/roster` | **Add shift** creates them; the roster dropdown then lists them (until then it only offers Off) |
| 13.2 | [ ] Plan a week's roster for a department | `/hr/roster` | Saves; overlaps shown as warnings |
| 13.3 | [ ] Check in and out as a staff member | `/hr/me` | Attendance recorded |
| 13.4 | [ ] Apply for leave, then approve it as HR | `/hr/me`, `/hr/leave` | Status changes; balance updates |
| 13.5 | [ ] Add a credential with an expiry date | `/hr/credentials` | Shows in the expiring list |
| 13.6 | [ ] Set a salary structure and run payroll | `/hr/payroll` | Payslips generated |

## 14. Reports and oversight (Management)

- [ ] Daily summary `/reports/daily-summary` matches what you did today
- [ ] Revenue `/reports/revenue`, bed occupancy `/reports/bed-occupancy`, pharmacy `/reports/pharmacy`, pending dues `/reports/pending-dues`
- [ ] Export one report to CSV or Excel
- [ ] Audit log `/settings/audit-log`: find your own actions from this session, including a patient record read
- [ ] MIS `/mis`, quality `/quality`, CRM `/crm`, system status `/sysadmin`

## 15. Cross-cutting checks (do these on any screen)

- [ ] **Back button:** appears next to the title on every staff page except the dashboard home, and on the public guide and docs pages. It is absent on the login page and the waiting-room screen
- [ ] **Permissions:** log in as Nurse and open a billing address by typing it. You should be refused
- [ ] **Session:** open the same account in two browsers, then end one session from the staff profile (Login and access)
- [ ] **Account lock:** this local setup has the lockout switched off; the hosted site still locks after 5 wrong passwords
- [ ] **Night theme:** switch to the dark theme and check one page from each section
- [ ] **Small screen:** narrow the window and check the sidebar menu opens

## Notes for this session's changes

Two things changed that you should test on purpose:
- **Staff and Users merge:** sections 1.2, 1.4, 1.5, 1.12 and 15 (Session) cover it. The old `/settings/users` address still exists but the sidebar no longer links to it.
- **Backend services were split** (lab, HR, IPD, with inventory and billing pending): sections 6, 13 and 8 are the ones most worth a careful pass, because the code moved even though behaviour should be identical.

## Failure log

Copy this block for each problem.

```
Section/step:
Role:
Screen address:
What I did:
What I expected:
What happened (message or screenshot):
```
