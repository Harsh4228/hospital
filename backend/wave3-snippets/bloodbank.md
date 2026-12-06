# Blood bank module: entries for the shared files

The `bloodbank` module (backend `src/modules/bloodbank`, schema `bloodbank.prisma`, migration
`20261206320000_bloodbank`, frontend `features/bloodbank` and `app/(dashboard)/bloodbank`) is built,
but it does not edit the shared files. Paste the blocks below into them. Until you do, `npm run typecheck`
in backend fails only on the missing permission strings, ID keys and event type; in frontend
`contract-check.ts` fails until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:seed` (syncs permissions and role bundles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { bloodbankRoutes } from './modules/bloodbank/bloodbank.routes.ts';
```

With the other event registrations' imports:

```ts
import { registerBloodbankPatientsMerged } from './modules/bloodbank/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(bloodbankRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerBloodbankPatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'bloodbank.read': { module: 'bloodbank', description: 'View blood stock, donors, donations and blood requests (patient-linked reads are audited)' },
  'bloodbank.donors.manage': { module: 'bloodbank', description: 'Register and edit blood donors and record donations' },
  'bloodbank.stock.manage': { module: 'bloodbank', description: 'Record screening results (release or discard bags) and discard expired or damaged units' },
  'bloodbank.requests.create': { module: 'bloodbank', description: 'Ask the blood bank for blood for a patient, cancel the request, and report a transfusion reaction' },
  'bloodbank.crossmatch': { module: 'bloodbank', description: 'Record the cross-match result of a bag against a patient' },
  'bloodbank.issue': { module: 'bloodbank', description: 'Issue a cross-matched bag to a patient (adds the charge to the bill)' },
```

Default role bundles (`DEFAULT_ROLES`). Add to the existing roles:

- `doctor`: `'bloodbank.read'`, `'bloodbank.requests.create'`
- `nurse` (if present): `'bloodbank.read'`, `'bloodbank.requests.create'`

And a new role (after `lab`):

```ts
  {
    key: 'blood_bank',
    name: 'Blood bank',
    description: 'Donors, donations, blood stock, cross-match and issue.',
    permissions: [
      'settings.read',
      'patients.read',
      'bloodbank.read',
      'bloodbank.donors.manage',
      'bloodbank.stock.manage',
      'bloodbank.requests.create',
      'bloodbank.crossmatch',
      'bloodbank.issue',
    ],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  blood_donor: { label: 'Blood donor', prefix: 'BD', resetRule: 'NEVER', padding: 6 },
  blood_bag: { label: 'Blood bag', prefix: 'BAG', resetRule: 'CALENDAR_YEAR', padding: 6 },
  blood_request: { label: 'Blood request', prefix: 'BR', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

The interface:

```ts
// A blood bag was issued to a patient on a blood request. Billing adds the charge for the
// component to the patient's bill (inside the issue transaction).
export interface BloodbankUnitIssuedEvent {
  name: 'BloodbankUnitIssued';
  requestId: string;
  requestNumber: string;
  unitId: string;
  bagNumber: string;
  component: 'WHOLE_BLOOD' | 'PRBC' | 'FFP' | 'PLATELETS' | 'CRYO';
  bloodGroup: 'A_POS' | 'A_NEG' | 'B_POS' | 'B_NEG' | 'AB_POS' | 'AB_NEG' | 'O_POS' | 'O_NEG';
  patientId: string;
  branchId: string;
  hospitalId: string;
}
```

And in `DomainEvent`:

```ts
  | BloodbankUnitIssuedEvent
```

### Charge on issue: open (needs the billing owner)

`billingService` has no clean "add one charge to this patient's bill" API:
`changeRunningBill(ctx, billId, ...)` needs the IPD running bill id and files every added line under
category `PHARMACY`; `createSaleBill` makes a `PHARMACY`-source bill. So bloodbank only publishes
`BloodbankUnitIssued` (a `TODO(billing)` marks the spot in `bloodbank.service.ts`). Proposed billing
handler, `billing/events/bloodbank-unit-issued.ts`:

1. Look up the price from a settings service with code `BLOOD-<component>` (e.g. `BLOOD-PRBC`), so
   the tariff and tax apply the usual way.
2. If the patient has an open IPD admission (`ipdService.openAdmissionId`), add the line to that
   draft running bill; otherwise create an OPD-source draft bill with the one line (as `createVisitBill` does).
3. Needs `changeRunningBill` to accept a `category` (or `serviceId`) on `add` lines, instead of always `PHARMACY`.

---

## 5. `frontend/shared/config/navigation.ts`

Import `Droplet` (and `HeartHandshake`, `ClipboardList` is already imported) from `lucide-react`.
New group after "Laboratory":

```ts
  {
    label: "Blood bank",
    items: [
      { href: "/bloodbank", label: "Blood stock", icon: Droplet, description: "Bags in stock by group and component, and what is near expiry", permission: "bloodbank.read" },
      { href: "/bloodbank/requests", label: "Blood requests", icon: ClipboardList, description: "Blood asked for patients: cross-match and issue", permission: "bloodbank.read" },
      { href: "/bloodbank/donors", label: "Donors", icon: HeartHandshake, description: "Register donors, check who may give, record donations", permission: "bloodbank.read" },
    ],
  },
```

---

## 6. `backend/openapi.yaml`

In `tags:`:

```yaml
  - name: Blood bank
```

At the end of `paths:`:

```yaml
  /bloodbank/stock:
    get:
      tags: [ Blood bank ]
      summary: Units on hand by blood group and component
      description: 'Permission: bloodbank.read. Available counts are in date; expired units still to be discarded are counted apart, as are units in quarantine (screening not back).'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodStock' }
  /bloodbank/donors:
    get:
      tags: [ Blood bank ]
      summary: Blood donors
      description: 'Permission: bloodbank.read. Search by name, donor number or phone digits. eligible=true lists only donors who may give whole blood today.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: bloodGroup, in: query, schema: { $ref: '#/components/schemas/BloodGroup' } }
        - { name: eligible, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ fullName, -fullName, donorNumber, -donorNumber, lastDonationAt, -lastDonationAt, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/BloodDonor' } }
    post:
      tags: [ Blood bank ]
      summary: Register a blood donor
      description: |
        Permission: bloodbank.donors.manage.
        422 DONOR_AGE (18 to 65 years), DUPLICATE_DONOR (same phone, last 10 digits), INVALID_DATE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/BloodDonorInput' }
      responses:
        '201':
          description: Registered
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodDonor' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/donors/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Blood bank ]
      summary: One donor, with whether they may give blood today
      description: 'Permission: bloodbank.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodDonor' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Blood bank ]
      summary: Edit a donor, or record a deferral found at the chair
      description: 'Permission: bloodbank.donors.manage. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/BloodDonorInput'
                - type: object
                  required: [ version ]
                  properties:
                    version: { type: integer }
                    deferredUntil: { type: string, format: date, nullable: true }
                    deferralReason: { type: string, nullable: true, maxLength: 300, description: Required with deferredUntil }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodDonor' }
        '409': { $ref: '#/components/responses/Error' }
  /bloodbank/donations:
    get:
      tags: [ Blood bank ]
      summary: Donations, newest first, with their bags
      description: 'Permission: bloodbank.read. Search by donor name or number.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: screeningStatus, in: query, schema: { type: string, enum: [ PENDING, NON_REACTIVE, REACTIVE ] } }
        - { name: donorId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ donatedAt, -donatedAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/BloodDonation' } }
    post:
      tags: [ Blood bank ]
      summary: Record a donation and make its bags (held in quarantine until screened)
      description: |
        Permission: bloodbank.donors.manage.
        One bag per component, numbered from the blood_bag sequence, expiring after the component's
        shelf life (whole blood 35 days, PRBC 42, FFP 365, platelets 5, cryo 365).
        422 DONOR_DEFERRED (age, 90 days since a whole-blood donation / 14 for apheresis, a deferral,
        haemoglobin under 12.5 g/dL, weight under 45 kg; details.nextEligibleOn), INVALID_COMPONENTS.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ donorId, volumeMl, components ]
              properties:
                donorId: { type: string, format: uuid }
                kind: { type: string, enum: [ WHOLE_BLOOD, APHERESIS ], default: WHOLE_BLOOD }
                volumeMl: { type: integer, minimum: 100, maximum: 600 }
                hemoglobinGdl: { type: number, nullable: true }
                weightKg: { type: number, nullable: true }
                components:
                  type: array
                  minItems: 1
                  maxItems: 5
                  items:
                    type: object
                    required: [ component, volumeMl ]
                    properties:
                      component: { $ref: '#/components/schemas/BloodComponent' }
                      volumeMl: { type: integer, minimum: 10, maximum: 600 }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodDonation' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/donations/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Blood bank ]
      summary: One donation with its bags
      description: 'Permission: bloodbank.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodDonation' }
  /bloodbank/donations/{id}/screening:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Blood bank ]
      summary: Record the screening result (TTI) of a donation
      description: |
        Permission: bloodbank.stock.manage.
        NON_REACTIVE releases the bags to stock. REACTIVE discards them and withdraws the donor.
        422 ALREADY_SCREENED. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, status ]
              properties:
                version: { type: integer }
                status: { type: string, enum: [ NON_REACTIVE, REACTIVE ] }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '200':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodDonation' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/units:
    get:
      tags: [ Blood bank ]
      summary: Blood units (bags), first expiry first
      description: |
        Permission: bloodbank.read. Search by bag number.
        forRequest=<request id> lists only available, in-date units of the request's component whose
        group suits its patient (the bags that may be cross-matched).
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ QUARANTINE, AVAILABLE, ISSUED, DISCARDED ] } }
        - { name: bloodGroup, in: query, schema: { $ref: '#/components/schemas/BloodGroup' } }
        - { name: component, in: query, schema: { $ref: '#/components/schemas/BloodComponent' } }
        - { name: nearExpiry, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: forRequest, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ expiresAt, -expiresAt, bagNumber, -bagNumber, collectedAt, -collectedAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/BloodUnit' } }
  /bloodbank/units/{id}/discard:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Blood bank ]
      summary: Discard a unit (expired, damaged ...) with a reason
      description: 'Permission: bloodbank.stock.manage. The unit is kept, marked discarded. 422 UNIT_ISSUED, UNIT_DISCARDED. 409 when the version is stale.'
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
        '200':
          description: Discarded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodUnit' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/requests:
    get:
      tags: [ Blood bank ]
      summary: Blood requests, newest first
      description: 'Permission: bloodbank.read. Search by request number or patient. With patientId, audited as a read of that patient.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ OPEN, FULFILLED, CANCELLED ] } }
        - { name: urgency, in: query, schema: { type: string, enum: [ ROUTINE, URGENT, EMERGENCY ] } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ createdAt, -createdAt, requestNumber, -requestNumber, urgency, -urgency ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/BloodRequest' } }
    post:
      tags: [ Blood bank ]
      summary: Ask for blood for a patient
      description: 'Permission: bloodbank.requests.create. 422 PATIENT_DECEASED.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ patientId, bloodGroup, component, units ]
              properties:
                patientId: { type: string, format: uuid }
                bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
                component: { $ref: '#/components/schemas/BloodComponent' }
                units: { type: integer, minimum: 1, maximum: 20 }
                urgency: { type: string, enum: [ ROUTINE, URGENT, EMERGENCY ], default: ROUTINE }
                indication: { type: string, nullable: true, maxLength: 300 }
                requiredBy: { type: string, format: date-time, nullable: true }
      responses:
        '201':
          description: Requested
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodRequest' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/requests/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Blood bank ]
      summary: One request with its cross-matches, issued bags and reactions
      description: 'Permission: bloodbank.read. Audited as a read of the patient.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodRequest' }
        '404': { $ref: '#/components/responses/Error' }
  /bloodbank/requests/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Blood bank ]
      summary: Cancel an open request
      description: 'Permission: bloodbank.requests.create. 422 REQUEST_CLOSED. 409 when the version is stale.'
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
        '200':
          description: Cancelled
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodRequest' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/requests/{id}/crossmatches:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Blood bank ]
      summary: Record a cross-match of a bag against the patient
      description: |
        Permission: bloodbank.crossmatch. Recorded with the user who did it.
        422 REQUEST_CLOSED, UNIT_NOT_AVAILABLE, UNIT_EXPIRED, WRONG_COMPONENT, GROUP_INCOMPATIBLE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ unitId, result ]
              properties:
                unitId: { type: string, format: uuid }
                result: { type: string, enum: [ COMPATIBLE, INCOMPATIBLE ] }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodRequest' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/requests/{id}/issue:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Blood bank ]
      summary: Issue a cross-matched compatible bag to the patient
      description: |
        Permission: bloodbank.issue. The bag becomes ISSUED; the request is FULFILLED with its last unit.
        422 REQUEST_CLOSED, REQUEST_FULFILLED, UNIT_NOT_AVAILABLE, UNIT_EXPIRED, NOT_CROSSMATCHED,
        CROSSMATCH_INCOMPATIBLE. 409 when the request version is stale.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, unitId ]
              properties:
                version: { type: integer }
                unitId: { type: string, format: uuid }
      responses:
        '200':
          description: Issued
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodRequest' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /bloodbank/requests/{id}/reactions:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Blood bank ]
      summary: Record a transfusion reaction to a bag issued on this request
      description: 'Permission: bloodbank.issue or bloodbank.requests.create. 422 UNIT_NOT_ISSUED, INVALID_DATE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ unitId, reaction, severity, occurredAt ]
              properties:
                unitId: { type: string, format: uuid }
                reaction: { type: string, minLength: 3, maxLength: 200 }
                severity: { type: string, enum: [ MILD, MODERATE, SEVERE ] }
                occurredAt: { type: string, format: date-time }
                note: { type: string, nullable: true, maxLength: 500 }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BloodRequest' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of `components: schemas:`:

```yaml
    BloodGroup:
      type: string
      enum: [ A_POS, A_NEG, B_POS, B_NEG, AB_POS, AB_NEG, O_POS, O_NEG ]

    BloodComponent:
      type: string
      enum: [ WHOLE_BLOOD, PRBC, FFP, PLATELETS, CRYO ]

    BloodDonorInput:
      type: object
      required: [ fullName, phone, bloodGroup, dateOfBirth ]
      properties:
        fullName: { type: string, minLength: 2, maxLength: 120 }
        phone: { type: string, description: Indian mobile or landline with STD code }
        gender: { type: string, enum: [ MALE, FEMALE, OTHER ], nullable: true }
        bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
        dateOfBirth: { type: string, format: date }
        lastDonationAt: { type: string, format: date, nullable: true }

    BloodDonor:
      type: object
      required: [ id, donorNumber, fullName, phone, gender, bloodGroup, dateOfBirth, lastDonationAt, deferredUntil, deferralReason, isActive, eligibility, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        donorNumber: { type: string, example: BD-000123 }
        fullName: { type: string }
        phone: { type: string }
        gender: { type: string, nullable: true }
        bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
        dateOfBirth: { type: string, format: date }
        lastDonationAt: { type: string, format: date, nullable: true }
        deferredUntil: { type: string, format: date, nullable: true }
        deferralReason: { type: string, nullable: true }
        isActive: { type: boolean, description: False once withdrawn (reactive screening) }
        eligibility:
          type: object
          required: [ eligible, reason, nextEligibleOn ]
          properties:
            eligible: { type: boolean }
            reason: { type: string, nullable: true }
            nextEligibleOn: { type: string, format: date, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    BloodUnit:
      type: object
      required: [ id, bagNumber, donationId, component, bloodGroup, volumeMl, collectedAt, expiresAt, status, expired, nearExpiry, issuedAt, issuedToPatientId, requestId, discardedAt, discardReason, version ]
      properties:
        id: { type: string, format: uuid }
        bagNumber: { type: string, example: BAG-2026-000123 }
        donationId: { type: string, format: uuid }
        component: { $ref: '#/components/schemas/BloodComponent' }
        bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
        volumeMl: { type: integer }
        collectedAt: { type: string, format: date-time }
        expiresAt: { type: string, format: date-time }
        status: { type: string, enum: [ QUARANTINE, AVAILABLE, ISSUED, DISCARDED ] }
        expired: { type: boolean, description: In stock or quarantine past its expiry (to be discarded) }
        nearExpiry: { type: boolean, description: 'In date, but within the component''s warning window (7 days red cells, 1 day platelets, 30 days plasma)' }
        issuedAt: { type: string, format: date-time, nullable: true }
        issuedToPatientId: { type: string, format: uuid, nullable: true }
        requestId: { type: string, format: uuid, nullable: true }
        discardedAt: { type: string, format: date-time, nullable: true }
        discardReason: { type: string, nullable: true }
        version: { type: integer }

    BloodDonation:
      type: object
      required: [ id, donor, kind, donatedAt, volumeMl, hemoglobinGdl, weightKg, screeningStatus, screenedAt, screeningNote, note, units, version ]
      properties:
        id: { type: string, format: uuid }
        donor:
          type: object
          required: [ id, donorNumber, fullName, bloodGroup ]
          properties:
            id: { type: string, format: uuid }
            donorNumber: { type: string }
            fullName: { type: string }
            bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
        kind: { type: string, enum: [ WHOLE_BLOOD, APHERESIS ] }
        donatedAt: { type: string, format: date-time }
        volumeMl: { type: integer }
        hemoglobinGdl: { type: number, nullable: true }
        weightKg: { type: number, nullable: true }
        screeningStatus: { type: string, enum: [ PENDING, NON_REACTIVE, REACTIVE ] }
        screenedAt: { type: string, format: date-time, nullable: true }
        screeningNote: { type: string, nullable: true }
        note: { type: string, nullable: true }
        units: { type: array, items: { $ref: '#/components/schemas/BloodUnit' } }
        version: { type: integer }

    BloodStock:
      type: object
      required: [ cells, totals ]
      properties:
        cells:
          type: array
          items:
            type: object
            required: [ bloodGroup, component, available, nearExpiry, expired, quarantine ]
            properties:
              bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
              component: { $ref: '#/components/schemas/BloodComponent' }
              available: { type: integer }
              nearExpiry: { type: integer }
              expired: { type: integer }
              quarantine: { type: integer }
        totals:
          type: object
          required: [ available, nearExpiry, expired, quarantine, openRequests ]
          properties:
            available: { type: integer }
            nearExpiry: { type: integer }
            expired: { type: integer }
            quarantine: { type: integer }
            openRequests: { type: integer }

    BloodRequest:
      type: object
      required: [ id, requestNumber, patient, bloodGroup, component, unitsRequested, unitsIssued, urgency, status, indication, requiredBy, cancelledAt, cancelReason, createdAt, crossmatches, issuedUnits, reactions, version ]
      properties:
        id: { type: string, format: uuid }
        requestNumber: { type: string, example: BR-2026-000123 }
        patient: { $ref: '#/components/schemas/PatientRef' }
        bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
        component: { $ref: '#/components/schemas/BloodComponent' }
        unitsRequested: { type: integer }
        unitsIssued: { type: integer }
        urgency: { type: string, enum: [ ROUTINE, URGENT, EMERGENCY ] }
        status: { type: string, enum: [ OPEN, FULFILLED, CANCELLED ] }
        indication: { type: string, nullable: true }
        requiredBy: { type: string, format: date-time, nullable: true }
        cancelledAt: { type: string, format: date-time, nullable: true }
        cancelReason: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        crossmatches:
          type: array
          items:
            type: object
            required: [ id, unitId, bagNumber, bloodGroup, result, testedBy, testedAt, note ]
            properties:
              id: { type: string, format: uuid }
              unitId: { type: string, format: uuid }
              bagNumber: { type: string }
              bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
              result: { type: string, enum: [ COMPATIBLE, INCOMPATIBLE ] }
              testedBy:
                type: object
                required: [ id, name ]
                properties:
                  id: { type: string, format: uuid }
                  name: { type: string, nullable: true }
              testedAt: { type: string, format: date-time }
              note: { type: string, nullable: true }
        issuedUnits:
          type: array
          items:
            type: object
            required: [ id, bagNumber, bloodGroup, component, issuedAt, issuedByName ]
            properties:
              id: { type: string, format: uuid }
              bagNumber: { type: string }
              bloodGroup: { $ref: '#/components/schemas/BloodGroup' }
              component: { $ref: '#/components/schemas/BloodComponent' }
              issuedAt: { type: string, format: date-time, nullable: true }
              issuedByName: { type: string, nullable: true }
        reactions:
          type: array
          items:
            type: object
            required: [ id, unitId, bagNumber, reaction, severity, occurredAt, note ]
            properties:
              id: { type: string, format: uuid }
              unitId: { type: string, format: uuid }
              bagNumber: { type: string }
              reaction: { type: string }
              severity: { type: string, enum: [ MILD, MODERATE, SEVERE ] }
              occurredAt: { type: string, format: date-time }
              note: { type: string, nullable: true }
        version: { type: integer }
```

---

## 7. Docs to update (not shared-file-blocked, but outside the module)

- `docs/features.md`: mark "Blood bank (donors, stock, cross-match, issue)" as built.
- `README.md` build status.
