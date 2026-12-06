# Radiology (RIS): what the shared files need

The radiology module is built in `backend/src/modules/radiology/` and `frontend/features/radiology/`,
with pages under `frontend/app/(dashboard)/radiology/`. These shared files were left alone; paste the
blocks below into them. Until then, backend `tsc` reports errors in `radiology.routes.ts`
(permission strings not in `Permission`) and in `radiology.service.ts` / `events/opd-visit-completed.ts`
(`'radiology_accession'` not an `IdSequenceKey`). Those are the only radiology typecheck errors.

## 1. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS` (after the `lab.*` block):

```ts
  'radiology.read': { module: 'radiology', description: 'View imaging orders, the radiology worklist and released reports' },
  'radiology.orders.create': { module: 'radiology', description: 'Order imaging studies (X-ray, CT, MRI, ultrasound), schedule them, mark them performed and cancel them' },
  'radiology.reports.write': { module: 'radiology', description: 'Write and edit draft radiology reports (findings and impression)' },
  'radiology.reports.verify': { module: 'radiology', description: 'Verify and release radiology reports, and add addenda to released ones' },
```

Default role bundles (`DEFAULT_ROLES`; admin gets everything already):

| Role key | Add |
| --- | --- |
| `doctor` | `'radiology.read'`, `'radiology.orders.create'` |
| `nurse` | `'radiology.read'` |
| `front_desk` | `'radiology.read'`, `'radiology.orders.create'` (walk-in imaging at the counter) |
| `lab` | `'radiology.read'`, `'radiology.orders.create'`, `'radiology.reports.write'`, `'radiology.reports.verify'` (until a separate Radiology role exists; the lab role stands for diagnostics) |
| `management` | `'radiology.read'` |

Optional, cleaner: a new default role instead of widening `lab`:

```ts
  {
    key: 'radiology',
    name: 'Radiology',
    description: 'Imaging worklist, scheduling, reports and release.',
    permissions: ['settings.read', 'patients.read', 'staff.read', 'radiology.read', 'radiology.orders.create', 'radiology.reports.write', 'radiology.reports.verify', 'billing.read'],
  },
```

Then run `npm run db:seed`. Note: verification refuses the person who wrote the draft
(`SAME_PERSON_VERIFY`), so a hospital needs two people with `radiology.reports.verify` or one
writer plus one verifier.

Route access (in `radiology.routes.ts`): schedule and perform accept `radiology.orders.create` OR
`radiology.reports.write` (technicians and radiologists); cancel needs `radiology.orders.create`;
addenda need `radiology.reports.verify`.

## 2. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES` (after `lab_sample`):

```ts
  radiology_accession: { label: 'Radiology accession', prefix: 'RAD', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

Gives `RAD-2026-000123`. This is also the PACS accession number (16 characters or fewer, as DICOM
Accession Number allows). The seed creates the row for each branch from this list.

## 3. `backend/src/app.ts`

Import (with the other module imports):

```ts
import { radiologyRoutes } from './modules/radiology/radiology.routes.ts';
import { registerRadiologyOpdVisitCompleted, registerRadiologyPatientsMerged } from './modules/radiology/index.ts';
```

After `v1.use(labRoutes);` (or at the end of the `v1.use(...)` list):

```ts
  v1.use(radiologyRoutes);
```

With the other `register...()` calls:

```ts
  registerRadiologyOpdVisitCompleted();
  registerRadiologyPatientsMerged();
```

## 4. `backend/src/common/events.ts`

No new event types. Radiology subscribes to the existing `OpdVisitCompleted` and `PatientsMerged`.

Billing / double charging: OPD imaging is already on the visit bill (`opd.service.ts` passes every
ordered service id, IMAGING included, to `billingService.createVisitBill`). The OpdVisitCompleted
handler therefore creates the orders with `billId = null` and makes no bill. Walk-in orders made on
the radiology screen open a draft bill through `billingService.createVisitBill` (same as walk-in lab
orders). Inpatient (`source: IPD`) orders are linked to the open admission but NOT charged yet:
`ipdService` exposes no running-bill id for a patient. Suggested follow-up (owner of ipd/billing):
add `ipdService.openAdmission(ctx, patientId, tx) -> { id, billId }` and then radiology can call
`billingService.changeRunningBill(ctx, billId, { summary, add: [{ code, name, quantity: 1, unitPriceMinor, tax }] }, tx)`
using the priced service. Until then the ward adds the study to the running bill by hand.

Also update the lab handler comment in `lab/events/opd-visit-completed.ts` ("Imaging stays on the
visit (radiology is Later)") when convenient; it is no longer true. Not edited (lab module).

## 5. `backend/openapi.yaml`

Tag (in `tags:`):

```yaml
  - name: Radiology
```

Paths (append under `paths:`):

```yaml
  /radiology/orders:
    get:
      tags: [ Radiology ]
      summary: Imaging orders (the radiology worklist), newest first
      description: 'Permission: radiology.read. Search by accession number, study, or patient name/MRN. OPEN means ordered, scheduled, performed or reported (not yet released). Audited when filtered by patientId.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ ORDERED, SCHEDULED, PERFORMED, REPORTED, VERIFIED, CANCELLED, OPEN ] } }
        - { name: modality, in: query, schema: { $ref: '#/components/schemas/RadiologyModality' } }
        - { name: source, in: query, schema: { type: string, enum: [ OPD, IPD, WALK_IN ] } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ createdAt, -createdAt, scheduledAt, -scheduledAt, accessionNumber, -accessionNumber, priority, -priority ] } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                allOf:
                  - $ref: '#/components/schemas/PageMeta'
                  - type: object
                    required: [ data ]
                    properties:
                      data: { type: array, items: { $ref: '#/components/schemas/RadiologyOrderSummary' } }
    post:
      tags: [ Radiology ]
      summary: Order an imaging study for a walk-in or admitted patient
      description: |
        Permission: radiology.orders.create. Audited.
        One order per study (one accession number). serviceId must be an active IMAGING service from the price master.
        WALK_IN opens a draft bill for the study. IPD links the open admission (no bill here).
        OPD orders are not made here: they come from the finished OPD visit, already on its bill.
        modality is taken from the service code/name when omitted.
        422 NOT_IMAGING, SERVICE_INACTIVE, NOT_ADMITTED, PATIENT_DECEASED, ID_FORMAT_MISSING.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ patientId, serviceId ]
              properties:
                patientId: { type: string, format: uuid }
                source: { type: string, enum: [ WALK_IN, IPD ], default: WALK_IN }
                serviceId: { type: string, format: uuid }
                modality: { $ref: '#/components/schemas/RadiologyModality' }
                bodyPart: { type: string, nullable: true, maxLength: 80 }
                priority: { $ref: '#/components/schemas/RadiologyPriority' }
                clinicalNotes: { type: string, nullable: true, maxLength: 1000 }
                orderingDoctorId: { type: string, format: uuid, nullable: true, description: 'staff id' }
      responses:
        '201':
          description: Ordered
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/RadiologyOrder' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Radiology ]
      summary: One imaging order with its report and addenda
      description: 'Permission: radiology.read. Audited. A draft report is shown only to radiology.reports.write / radiology.reports.verify; others get report: null until it is released.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/RadiologyOrder' }
        '404': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}/schedule:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Radiology ]
      summary: Book or move the slot of a study not yet performed
      description: 'Permission: radiology.orders.create or radiology.reports.write. 409 STALE_RECORD, 422 INVALID_STATUS_CHANGE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, scheduledAt ]
              properties:
                version: { type: integer }
                scheduledAt: { type: string, format: date-time }
                room: { type: string, nullable: true, maxLength: 60 }
      responses:
        '200': { $ref: '#/components/responses/RadiologyOrderResponse' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}/perform:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Radiology ]
      summary: Mark the study performed (images taken)
      description: 'Permission: radiology.orders.create or radiology.reports.write. From ORDERED or SCHEDULED. 409 STALE_RECORD, 422 INVALID_STATUS_CHANGE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version ]
              properties:
                version: { type: integer }
                note: { type: string, nullable: true, maxLength: 500 }
      responses:
        '200': { $ref: '#/components/responses/RadiologyOrderResponse' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Radiology ]
      summary: Cancel a study not yet performed, with the reason
      description: 'Permission: radiology.orders.create. The order is kept. 409 STALE_RECORD, 422 INVALID_STATUS_CHANGE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, reason ]
              properties:
                version: { type: integer }
                reason: { type: string, minLength: 3, maxLength: 300 }
      responses:
        '200': { $ref: '#/components/responses/RadiologyOrderResponse' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}/report:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Radiology ]
      summary: Write or edit the draft report (findings and impression)
      description: 'Permission: radiology.reports.write. From PERFORMED or REPORTED; the order becomes REPORTED. 409 STALE_RECORD, 422 REPORT_RELEASED (add an addendum instead), INVALID_STATUS_CHANGE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, findings, impression ]
              properties:
                version: { type: integer }
                findings: { type: string, minLength: 1, maxLength: 20000 }
                impression: { type: string, minLength: 1, maxLength: 5000 }
      responses:
        '200': { $ref: '#/components/responses/RadiologyOrderResponse' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}/verify:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Radiology ]
      summary: Verify and release the report
      description: 'Permission: radiology.reports.verify. Only a REPORTED order; the report becomes FINAL and never changes. 422 SAME_PERSON_VERIFY (the writer cannot verify), REPORT_MISSING, INVALID_STATUS_CHANGE. 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version ]
              properties:
                version: { type: integer }
      responses:
        '200': { $ref: '#/components/responses/RadiologyOrderResponse' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /radiology/orders/{id}/addenda:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Radiology ]
      summary: Add an addendum to a released report
      description: 'Permission: radiology.reports.verify. Only a VERIFIED order; the released report itself is unchanged. 409 STALE_RECORD, 422 INVALID_STATUS_CHANGE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, text ]
              properties:
                version: { type: integer }
                text: { type: string, minLength: 3, maxLength: 5000 }
                reason: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/RadiologyOrder' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

Under `components: responses:` (next to `Error`):

```yaml
    RadiologyOrderResponse:
      description: OK
      content:
        application/json:
          schema:
            type: object
            required: [ data ]
            properties:
              data: { $ref: '#/components/schemas/RadiologyOrder' }
```

(If you prefer not to add a shared response, inline that block in each of the five `'200'` responses.)

Under `components: schemas:`:

```yaml
    RadiologyModality:
      type: string
      enum: [ XRAY, CT, MRI, USG, OTHER ]

    RadiologyPriority:
      type: string
      enum: [ ROUTINE, URGENT, STAT ]

    RadiologyPersonRef:
      type: object
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }

    RadiologyOrderSummary:
      type: object
      required: [ id, accessionNumber, patient, source, studyName, modality, bodyPart, priority, orderingDoctorName, status, scheduledAt, scheduledRoom, performedAt, viewerUrl, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        accessionNumber: { type: string, example: RAD-2026-000123 }
        patient: { $ref: '#/components/schemas/PatientRef' }
        source: { type: string, enum: [ OPD, IPD, WALK_IN ] }
        studyName: { type: string, example: X-ray chest PA view }
        modality: { $ref: '#/components/schemas/RadiologyModality' }
        bodyPart: { type: string, nullable: true }
        priority: { $ref: '#/components/schemas/RadiologyPriority' }
        orderingDoctorName: { type: string, nullable: true }
        status: { type: string, enum: [ ORDERED, SCHEDULED, PERFORMED, REPORTED, VERIFIED, CANCELLED ], description: 'REPORTED = draft report written; VERIFIED = released' }
        scheduledAt: { type: string, format: date-time, nullable: true }
        scheduledRoom: { type: string, nullable: true }
        performedAt: { type: string, format: date-time, nullable: true }
        viewerUrl: { type: string, format: uri, nullable: true, description: 'PACS_VIEWER_URL with {accession} replaced (or ?accession= appended). Null when PACS_VIEWER_URL is not set or the study is not yet performed.' }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    RadiologyReport:
      type: object
      required: [ status, findings, impression, reportedBy, reportedAt, verifiedBy, verifiedAt ]
      properties:
        status: { type: string, enum: [ DRAFT, FINAL ] }
        findings: { type: string }
        impression: { type: string }
        reportedBy: { allOf: [ { $ref: '#/components/schemas/RadiologyPersonRef' } ], nullable: true }
        reportedAt: { type: string, format: date-time }
        verifiedBy: { allOf: [ { $ref: '#/components/schemas/RadiologyPersonRef' } ], nullable: true }
        verifiedAt: { type: string, format: date-time, nullable: true }

    RadiologyAddendum:
      type: object
      required: [ id, text, reason, addedBy, addedAt ]
      properties:
        id: { type: string, format: uuid }
        text: { type: string }
        reason: { type: string, nullable: true }
        addedBy: { allOf: [ { $ref: '#/components/schemas/RadiologyPersonRef' } ], nullable: true }
        addedAt: { type: string, format: date-time }

    RadiologyOrder:
      allOf:
        - $ref: '#/components/schemas/RadiologyOrderSummary'
        - type: object
          required: [ opdVisitId, admissionId, serviceId, clinicalNotes, orderingDoctorId, performedBy, technicianNote, cancelledAt, cancelReason, billId, report, addenda ]
          properties:
            opdVisitId: { type: string, format: uuid, nullable: true }
            admissionId: { type: string, format: uuid, nullable: true }
            serviceId: { type: string, format: uuid }
            clinicalNotes: { type: string, nullable: true }
            orderingDoctorId: { type: string, format: uuid, nullable: true }
            performedBy: { allOf: [ { $ref: '#/components/schemas/RadiologyPersonRef' } ], nullable: true }
            technicianNote: { type: string, nullable: true }
            cancelledAt: { type: string, format: date-time, nullable: true }
            cancelReason: { type: string, nullable: true }
            billId: { type: string, format: uuid, nullable: true, description: 'Draft bill of a walk-in order. Null for OPD (on the visit bill) and IPD.' }
            report: { allOf: [ { $ref: '#/components/schemas/RadiologyReport' } ], nullable: true, description: 'Null before a report is written, and for a draft when the caller lacks radiology.reports.write/verify.' }
            addenda: { type: array, items: { $ref: '#/components/schemas/RadiologyAddendum' } }
```

After pasting: `npm run gen:api` in `frontend/`, then add
`frontend/features/radiology/contract-check.ts` (not added yet because the schemas do not exist in
`openapi.d.ts`; it would fail `tsc`):

```ts
// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { RadiologyOrder, RadiologyOrderSummary } from "./types";

export const contract: [
  SameFields<RadiologyOrderSummary, ApiSchema<"RadiologyOrderSummary">>,
  SameFields<RadiologyOrder, ApiSchema<"RadiologyOrder">>,
] = [true, true];
```

(`SameFields` compares field names; `ApiSchema<"RadiologyOrder">` is an intersection from `allOf`,
which `keyof` handles.)

## 6. `frontend/shared/config/navigation.ts`

Add `ScanLine` and `FileScan` (or `FilePlus2`, already imported) to the `lucide-react` import, then
a group after "Laboratory":

```ts
  {
    label: "Radiology",
    items: [
      { href: "/radiology", label: "Imaging worklist", icon: ScanLine, description: "X-ray, CT, MRI and ultrasound from order to released report", permission: "radiology.read" },
      { href: "/radiology/orders/new", label: "Order imaging", icon: FilePlus2, description: "An imaging study for a walk-in or admitted patient", permission: "radiology.orders.create" },
    ],
  },
```

## 7. Docs (not edited)

- `docs/features.md` section 9: "Radiology orders and report writing (X-ray, CT, MRI, USG)" can move
  from Later to v1 (built).
- `backend/.env.example` already documents `PACS_VIEWER_URL`; suggest extending its comment:
  `# e.g. https://pacs.example/viewer?accession={accession}; without {accession}, ?accession= is appended`.

## Migration

`backend/src/database/migrations/20261206310000_radiology/migration.sql` is hand-written to match
`src/database/schema/radiology.prisma` (tables `radiology_order`, `radiology_report`,
`radiology_addendum`; enums `radiology_modality`, `radiology_order_status`, `radiology_order_source`,
`radiology_priority`, `radiology_report_status`). Not applied: no database was running. Run
`npx prisma migrate diff` against a dev database once available to confirm there is no drift.
