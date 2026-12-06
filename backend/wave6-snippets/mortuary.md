# Mortuary module: entries for the shared files

The `mortuary` module (backend `src/modules/mortuary`, schema `mortuary.prisma`, migration
`20261206530000_mortuary`, frontend `features/mortuary` and `app/(dashboard)/mortuary`) is built,
but it does not edit the shared files. Paste the blocks below into them. Until you do, backend
`npm run typecheck` fails only on the missing permission strings and the `mortuary_case` ID key; in
frontend `contract-check.ts` fails until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:deploy`, `npm run db:seed` (syncs permissions and role bundles), and
`npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { mortuaryRoutes } from './modules/mortuary/mortuary.routes.ts';
```

With the other event registrations' imports:

```ts
import { registerMortuaryPatientsMerged } from './modules/mortuary/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(mortuaryRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerMortuaryPatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'mortuary.read': { module: 'mortuary', description: 'View the mortuary board, chambers and body records (every record read is audited)' },
  'mortuary.manage': { module: 'mortuary', description: 'Set up cold chambers, admit bodies, assign chambers, record post-mortem status and death certificate details' },
  'mortuary.release': { module: 'mortuary', description: 'Hand a body over to relatives or police (MLC bodies need the police NOC)' },
```

Default role bundles (`DEFAULT_ROLES`). A new role (after the last clinical support role):

```ts
  {
    key: 'mortuary',
    name: 'Mortuary',
    description: 'Cold chambers, body admission, death certificate details and handover.',
    permissions: ['settings.read', 'patients.read', 'mortuary.read', 'mortuary.manage', 'mortuary.release'],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`.) Optionally add `'mortuary.read'` to `doctor`.

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  mortuary_case: { label: 'Mortuary case', prefix: 'MRT', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

No new events. The module subscribes to the existing `PatientsMerged`.

---

## 5. `frontend/shared/config/navigation.ts`

Import `Snowflake` and `FileText` from `lucide-react` (skip any already imported). New group after
"Blood bank":

```ts
  {
    label: "Mortuary",
    items: [
      { href: "/mortuary", label: "Mortuary board", icon: Snowflake, description: "Cold chambers, who is in each and for how many days", permission: "mortuary.read" },
      { href: "/mortuary/cases", label: "Body register", icon: FileText, description: "Bodies admitted and released, handover and death certificate details", permission: "mortuary.read" },
    ],
  },
```

---

## 6. `backend/openapi.yaml`

In `tags:` (at the end of the list):

```yaml
  - name: Mortuary
```

Just before `components:` (at the end of `paths:`):

```yaml
  /mortuary/chambers:
    get:
      tags: [ Mortuary ]
      summary: The mortuary board, every cold chamber with its occupant
      description: 'Permission: mortuary.read. Each chamber holds one body. daysInStorage counts whole days since admission. Occupant names are shown, so the read is audited (one entry per occupied chamber).'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/MortuaryChamber' } }
    post:
      tags: [ Mortuary ]
      summary: Add a cold chamber
      description: |
        Permission: mortuary.manage.
        422 DUPLICATE_CHAMBER (the code is in use).
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ code ]
              properties:
                code: { type: string, minLength: 1, maxLength: 20, example: CH-01 }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryChamber' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /mortuary/chambers/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Mortuary ]
      summary: Rename a chamber, or put it in or out of maintenance
      description: |
        Permission: mortuary.manage. 409 when the version is stale.
        422 DUPLICATE_CHAMBER, CHAMBER_OCCUPIED (an occupied chamber cannot go into maintenance; release or move the body first).
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, code, maintenance ]
              properties:
                version: { type: integer }
                code: { type: string, minLength: 1, maxLength: 20 }
                maintenance: { type: boolean, description: True puts a free chamber into maintenance; false makes it free again }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryChamber' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /mortuary/cases:
    get:
      tags: [ Mortuary ]
      summary: The body register
      description: 'Permission: mortuary.read. Search by case number, patient name or MRN, or the description of an unknown body. Newest admission first.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ IN_STORAGE, RELEASED ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ caseNumber, -caseNumber, admittedAt, -admittedAt, timeOfDeath, -timeOfDeath ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/MortuaryCase' } }
    post:
      tags: [ Mortuary ]
      summary: Admit a body to the mortuary
      description: |
        Permission: mortuary.manage.
        Either a registered patient (patientId; the patient is marked deceased at timeOfDeath) or an
        unknown or brought-dead person (unknownDescription). A medico-legal body needs the police
        station; emergencyCaseId links the emergency MLC and must belong to the same patient and be MLC.
        The chamber, if given, must be free; it becomes occupied in the same transaction.
        Numbered from the mortuary_case sequence (MRT, resets each calendar year).
        422 PATIENT_REQUIRED, ALREADY_IN_MORTUARY (the patient already has a body in storage),
        CHAMBER_NOT_FREE, NOT_MLC_CASE, CASE_PATIENT_MISMATCH, INVALID_TIME (time of death in the future).
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/MortuaryAdmitInput' }
      responses:
        '201':
          description: Admitted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryCase' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /mortuary/cases/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Mortuary ]
      summary: One body record, with handover and death certificate details
      description: 'Permission: mortuary.read. Audited. The receiver''s ID number is never returned, only its last 4 characters.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryCase' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Mortuary ]
      summary: Update the cause of death, police details and post-mortem status
      description: |
        Permission: mortuary.manage. 409 when the version is stale.
        422 CASE_RELEASED (a released body's record is closed), POST_MORTEM_NOT_REQUESTED (done without requested).
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, causeOfDeath, isMlc, postMortemRequested, postMortemDone ]
              properties:
                version: { type: integer }
                causeOfDeath: { type: string, nullable: true, maxLength: 1000 }
                isMlc: { type: boolean }
                policeStation: { type: string, nullable: true, maxLength: 120, description: Required when isMlc }
                firNumber: { type: string, nullable: true, maxLength: 60 }
                postMortemRequested: { type: boolean }
                postMortemDone: { type: boolean }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryCase' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /mortuary/cases/{id}/chamber:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Mortuary ]
      summary: Put the body in a chamber, or move it to another
      description: |
        Permission: mortuary.manage. 409 when the version is stale.
        The old chamber is freed and the new one occupied in one transaction.
        422 CASE_RELEASED, CHAMBER_NOT_FREE.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, chamberId ]
              properties:
                version: { type: integer }
                chamberId: { type: string, format: uuid }
      responses:
        '200':
          description: Moved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryCase' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /mortuary/cases/{id}/certificate:
    parameters:
      - $ref: '#/components/parameters/id'
    put:
      tags: [ Mortuary ]
      summary: Record the medical certificate of cause of death details (for Form 4 / 4A)
      description: 'Permission: mortuary.manage. 409 when the version is stale. Can be corrected later; every change is audited.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/MortuaryCertificateInput'
                - type: object
                  required: [ version ]
                  properties:
                    version: { type: integer }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryCase' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
  /mortuary/cases/{id}/release:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Mortuary ]
      summary: Hand the body over and free its chamber
      description: |
        Permission: mortuary.release. 409 when the version is stale.
        The receiver's ID number is stored encrypted (Aadhaar: last 4 digits only) and never returned.
        The chamber is freed in the same transaction.
        422 CASE_RELEASED, POLICE_NOC_REQUIRED (a medico-legal body), POST_MORTEM_PENDING (requested but not done),
        INVALID_TIME (release before admission or in the future).
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/MortuaryReleaseInput' }
      responses:
        '200':
          description: Released
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MortuaryCase' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (`components: schemas:`):

```yaml
    MortuaryChamber:
      type: object
      required: [ id, code, status, note, occupant, version ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string, example: CH-01 }
        status: { type: string, enum: [ FREE, OCCUPIED, MAINTENANCE ] }
        note: { type: string, nullable: true }
        occupant:
          type: object
          nullable: true
          required: [ caseId, caseNumber, displayName, admittedAt, daysInStorage, isMlc, postMortemRequested, postMortemDone ]
          properties:
            caseId: { type: string, format: uuid }
            caseNumber: { type: string }
            displayName: { type: string, description: The patient's name, or the description of an unknown body }
            admittedAt: { type: string, format: date-time }
            daysInStorage: { type: integer }
            isMlc: { type: boolean }
            postMortemRequested: { type: boolean }
            postMortemDone: { type: boolean }
        version: { type: integer }

    MortuaryAdmitInput:
      type: object
      required: [ timeOfDeath, source, isMlc ]
      properties:
        patientId: { type: string, format: uuid, nullable: true }
        unknownDescription: { type: string, nullable: true, maxLength: 500, description: 'Required without patientId, e.g. "Unknown male, about 40, brought by 108 ambulance"' }
        timeOfDeath: { type: string, format: date-time }
        causeOfDeath: { type: string, nullable: true, maxLength: 1000 }
        source: { type: string, enum: [ IPD_DEATH, EMERGENCY, BROUGHT_DEAD ] }
        isMlc: { type: boolean }
        policeStation: { type: string, nullable: true, maxLength: 120, description: Required when isMlc }
        firNumber: { type: string, nullable: true, maxLength: 60 }
        emergencyCaseId: { type: string, format: uuid, nullable: true, description: The emergency case whose medico-legal record this body belongs to }
        chamberId: { type: string, format: uuid, nullable: true }
        postMortemRequested: { type: boolean, default: false }

    MortuaryCertificateInput:
      type: object
      required: [ immediateCause, mannerOfDeath, certifyingDoctorName ]
      properties:
        immediateCause: { type: string, minLength: 2, maxLength: 300, description: Part I (a), the disease or condition directly leading to death }
        immediateInterval: { type: string, nullable: true, maxLength: 60, description: Interval between onset and death }
        antecedentCause: { type: string, nullable: true, maxLength: 300, description: Part I (b), due to }
        antecedentInterval: { type: string, nullable: true, maxLength: 60 }
        underlyingCause: { type: string, nullable: true, maxLength: 300, description: Part I (c), the underlying cause }
        underlyingInterval: { type: string, nullable: true, maxLength: 60 }
        otherConditions: { type: string, nullable: true, maxLength: 500, description: Part II, other significant conditions }
        mannerOfDeath: { type: string, enum: [ NATURAL, ACCIDENT, SUICIDE, HOMICIDE, PENDING_INVESTIGATION ] }
        certifyingDoctorName: { type: string, minLength: 2, maxLength: 120 }
        certifyingDoctorRegNo: { type: string, nullable: true, maxLength: 40, description: Medical council registration number }

    MortuaryCertificate:
      type: object
      required: [ immediateCause, immediateInterval, antecedentCause, antecedentInterval, underlyingCause, underlyingInterval, otherConditions, mannerOfDeath, certifyingDoctorName, certifyingDoctorRegNo, certifiedAt ]
      properties:
        immediateCause: { type: string }
        immediateInterval: { type: string, nullable: true }
        antecedentCause: { type: string, nullable: true }
        antecedentInterval: { type: string, nullable: true }
        underlyingCause: { type: string, nullable: true }
        underlyingInterval: { type: string, nullable: true }
        otherConditions: { type: string, nullable: true }
        mannerOfDeath: { type: string, enum: [ NATURAL, ACCIDENT, SUICIDE, HOMICIDE, PENDING_INVESTIGATION ] }
        certifyingDoctorName: { type: string }
        certifyingDoctorRegNo: { type: string, nullable: true }
        certifiedAt: { type: string, format: date-time }

    MortuaryReleaseInput:
      type: object
      required: [ version, receiverName, receiverRelation, receiverIdType, receiverIdNumber, receiverPhone, witnessName, releasedAt ]
      properties:
        version: { type: integer }
        receiverName: { type: string, minLength: 2, maxLength: 120 }
        receiverRelation: { type: string, minLength: 2, maxLength: 60, example: Son }
        receiverIdType: { type: string, enum: [ AADHAAR, PAN, VOTER_ID, PASSPORT, DRIVING_LICENCE, OTHER ] }
        receiverIdNumber: { type: string, minLength: 4, maxLength: 30, description: Stored encrypted; never returned }
        receiverPhone: { type: string, description: Indian mobile or landline with STD code }
        witnessName: { type: string, minLength: 2, maxLength: 120 }
        releasedAt: { type: string, format: date-time }
        policeNocReference: { type: string, nullable: true, maxLength: 80, description: Required for a medico-legal body }
        note: { type: string, nullable: true, maxLength: 500 }

    MortuaryRelease:
      type: object
      required: [ releasedAt, receiverName, receiverRelation, receiverIdType, receiverIdLast4, receiverPhone, witnessName, policeNocReference, note, releasedByName ]
      properties:
        releasedAt: { type: string, format: date-time }
        receiverName: { type: string }
        receiverRelation: { type: string }
        receiverIdType: { type: string, enum: [ AADHAAR, PAN, VOTER_ID, PASSPORT, DRIVING_LICENCE, OTHER ] }
        receiverIdLast4: { type: string }
        receiverPhone: { type: string }
        witnessName: { type: string }
        policeNocReference: { type: string, nullable: true }
        note: { type: string, nullable: true }
        releasedByName: { type: string, nullable: true }

    MortuaryCase:
      type: object
      required: [ id, caseNumber, patient, unknownDescription, displayName, timeOfDeath, causeOfDeath, source, isMlc, policeStation, firNumber, emergencyCaseId, chamber, admittedAt, daysInStorage, status, postMortemRequested, postMortemDone, release, certificate, version ]
      properties:
        id: { type: string, format: uuid }
        caseNumber: { type: string, example: MRT-2026-000001 }
        patient:
          type: object
          nullable: true
          required: [ id, mrn, fullName ]
          properties:
            id: { type: string, format: uuid }
            mrn: { type: string }
            fullName: { type: string }
        unknownDescription: { type: string, nullable: true }
        displayName: { type: string }
        timeOfDeath: { type: string, format: date-time }
        causeOfDeath: { type: string, nullable: true }
        source: { type: string, enum: [ IPD_DEATH, EMERGENCY, BROUGHT_DEAD ] }
        isMlc: { type: boolean }
        policeStation: { type: string, nullable: true }
        firNumber: { type: string, nullable: true }
        emergencyCaseId: { type: string, format: uuid, nullable: true }
        chamber:
          type: object
          nullable: true
          required: [ id, code ]
          properties:
            id: { type: string, format: uuid }
            code: { type: string }
        admittedAt: { type: string, format: date-time }
        daysInStorage: { type: integer, description: Whole days from admission to release (or now) }
        status: { type: string, enum: [ IN_STORAGE, RELEASED ] }
        postMortemRequested: { type: boolean }
        postMortemDone: { type: boolean }
        release:
          nullable: true
          allOf:
            - $ref: '#/components/schemas/MortuaryRelease'
        certificate:
          nullable: true
          allOf:
            - $ref: '#/components/schemas/MortuaryCertificate'
        version: { type: integer }
```

---

## 7. Other modules

Nothing new is needed. The module uses what is already exported:

- `patientsService.brief`, `briefs`, `search` and `markDeceased` (`modules/patients/index.ts`). Admitting a
  registered patient calls `markDeceased(ctx, patientId, timeOfDeath, tx)` inside the admission transaction.
- `emergencyService.getCase` (`modules/emergency/index.ts`) to check that a linked emergency case is MLC and
  belongs to the same patient. The emergency MLC is one per case, so the body stores `emergency_case_id`.
  A neater link would be an exported `mlcService.get` (to store the MLC id and number); optional.

---

## 8. Docs (`docs/features.md`)

Add or change the row under the clinical support section:

```md
| Mortuary (cold chambers, body admission, handover, death certificate details) | Built | Chamber board with days in storage; patient or unknown body; MLC police details and NOC on release; receiver ID encrypted; Form 4/4A data with print view |
```

Decision-record draft (unnumbered) not needed: the receiver ID follows decision 0008 (Aadhaar last 4 only).

---

## 9. Left for polish

- Pick the linked emergency MLC from a list (today the emergency case id is pasted); store the MLC id/number.
- A death-in-IPD shortcut from the discharge/death summary (prefill patient and time of death).
- Body register filters by source / MLC, and a "days in storage over N" alert on the board.
- Print handover slip (receiver, witness, NOC) next to the certificate print.
- Frontend screen tests beyond the release dialog (admit, certificate).
- `react-hooks/incompatible-library` lint warnings from `watch()` in two dialogs (warnings, same as other modules).

## 10. Verification

- Backend: `npx prisma validate` and `npx prisma generate` pass. `npx tsc --noEmit`: the only errors in
  mortuary files are the missing `mortuary.*` permission strings (routes) and the `mortuary_case` ID key,
  both supplied by sections 2 and 3. `npx vitest run src/modules/mortuary`: 12 tests pass.
- Frontend: `npx tsc --noEmit`: only `contract-check.ts` (needs section 6 and `npm run gen:api`) and the
  `PageProps<"/mortuary/cases/[id]...">` route types (generated by Next typegen on the next `next dev`/build)
  fail. `npx eslint`: 0 errors, 2 warnings. `npx vitest run features/mortuary`: 8 tests pass.
