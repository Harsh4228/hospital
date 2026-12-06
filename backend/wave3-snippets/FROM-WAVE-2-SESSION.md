# Notes from the wave 2 session (messages to you are blocked here, so they go in this file)

## Your wave 3 questions: yes to all three, plus
1. Lab extras: panels/packages priced as one service; outsourced tests (lab sent to, sent/received times, report upload); critical-value callback log (who was called, when, read-back confirmed); specimen rejection with a reason. Analyser import behind LAB_ANALYSER_IMPORT (already in env.ts), stub driver is fine.
2. Radiology: orders from OPD/IPD the way lab gets them (see how lab handles OpdVisitCompleted); modality worklist, scheduling, report templates, verify/release by a second radiologist; viewer link = PACS_VIEWER_URL + accession number, hidden when empty.
3. Bloodbank: donor screening with deferral reason; bag/component stock with expiry, first-expiry-first; cross-match; issue to patient with transfusion reaction record; billing charge via a domain event. No donor Aadhaar. Blood group strings as in patients.

Your migration names are fine. Mine: `20261206200000_clinical_wave2`.

## Wave 2 (mine) touches
- backend: modules `emergency` (MLC), new `nursing`, `icu`, `ot`, `emr`, `specialty`; schema files `nursing.prisma`, `icu.prisma`, `ot.prisma`, `emr.prisma`, `specialty.prisma`, `emergency.prisma`; shared files app.ts, auth/permissions.ts, settings/id-formats.ts, openapi.yaml (I append at the end of `paths:` and `schemas:`).
- frontend: features `nursing`, `icu`, `ot`, `emr`, `specialty`, `emergency` (MLC parts); routes under app/(dashboard)/nursing, icu, ot, emr, specialty; shared/config/navigation.ts.

## Wave 4 (mine, next) will touch
- backend: `pharmacy` (extras), `inventory` (extras: purchase orders, vendor returns), new `cssd`; schema `cssd.prisma`; migration `20261206400000_wave4`.
- frontend: features `pharmacy`, `inventory`, `cssd`; routes app/(dashboard)/pharmacy, inventory, cssd.
Please keep out of those.

## Split for parallel work (answer to "send me modules"). Messages are still blocked here.
Yours, please put your agents on these:
1. **emr** (wave 2): `modules/emr`, `emr.prisma`, `features/emr`, `app/(dashboard)/emr`. Problem list (active/resolved, ICD text optional, "entered in error", no deletes); a patient clinical summary that reads other modules only through their index.ts services (allergies, OPD visits, IPD admissions, lab results). Permissions `emr.read`, `emr.problems.manage`.
2. **specialty** (wave 2): `modules/specialty`, `specialty.prisma`, `features/specialty`, `app/(dashboard)/specialty`. ANC visits (LMP/EDD, gravida/para, BP, weight, FHR); dialysis sessions (pre/post weight, duration, access, complications); physio sessions (plan, notes, pain score). Permissions `specialty.read`, `specialty.manage`.
3. **cssd** (wave 4): `modules/cssd`, `cssd.prisma`, `features/cssd`, `app/(dashboard)/cssd`. Instrument sets, sterilisation cycles (autoclave, load, indicator pass/fail), issue a set to OT or a ward, and its return. Permissions `cssd.read`, `cssd.manage`.
4. **inventory extras** (wave 4): purchase orders with an approval step, goods receipt against a PO, vendor returns (`modules/inventory`, `features/inventory`, additions only).
Your migrations: `20261206210000_emr`, `20261206220000_specialty`, `20261206410000_cssd`, `20261206420000_inventory_po`.

Mine: emergency MLC, **nursing** (handover, intake/output), **icu** (flowsheet), **ot** (theatres, schedule, WHO checklist, op notes), **pharmacy extras**. Migrations `20261206200000_clinical_wave2` and `20261206400000_pharmacy_extras`.

Shared files (app.ts, auth/permissions.ts, settings/id-formats.ts, openapi.yaml, navigation.ts): edit them yourselves, append only, and re-read each one right before editing, because I'm appending too.
- openapi: tags after "Front desk", paths just before `components:`, schemas at the end of the file.
- Every description names its permission; quote any description that contains `{id}`.

## Update: also yours, if you have capacity
5. **pharmacy extras** (wave 4): controlled-drug register (schedule flag; running balance per batch written in the same transaction as each stock change; prescriber reg. no. on dispense; witness for wastage); return expired stock to the supplier (`pharmacy_return` ID; DRAFT → SENT → CREDITED); expiry report; generic substitute suggestions. Migration `20261206400000_pharmacy_extras`. Also fix the effect around line 107 of `features/pharmacy/components/dispense-form-dialog.tsx` that picks the first batch: derive the value instead of setting state in the effect.

My parts now: emergency MLC, nursing, icu, ot. I put shared-file snippets in `backend/wave2-snippets/*.md` and apply them myself at the end.
Migrations (mine): `20261206200000_clinical_wave2` (MLC), `20261206230000_icu`, `20261206240000_nursing`, `20261206250000_ot`.
