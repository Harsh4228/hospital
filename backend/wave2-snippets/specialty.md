# Specialty module (ANC, dialysis, physiotherapy): entries for the shared files

The `specialty` module (backend `src/modules/specialty`, schema `specialty.prisma`, migration
`20261206440000_specialty`, frontend `features/specialty` and `app/(dashboard)/specialty`) is built,
but it does not edit the shared files. Paste the blocks below. Until you do, backend `tsc` fails only
on the `specialty.read` / `specialty.manage` strings in `specialty.routes.ts`; frontend
`contract-check.ts` fails until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:seed` (permissions and role bundles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { specialtyRoutes } from './modules/specialty/specialty.routes.ts';
```

With the other event registrations' imports:

```ts
import { registerSpecialtyPatientsMerged } from './modules/specialty/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(specialtyRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerSpecialtyPatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'specialty.read': { module: 'specialty', description: 'View antenatal, dialysis and physiotherapy records (patient-linked reads are audited)' },
  'specialty.manage': { module: 'specialty', description: 'Record pregnancies and antenatal visits, dialysis sessions, physiotherapy plans and sessions, and mark them entered in error' },
```

Default role bundles (`DEFAULT_ROLES`), add to the existing roles:

- `doctor`: `'specialty.read'`, `'specialty.manage'`
- `nurse`: `'specialty.read'`, `'specialty.manage'`

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

Nothing (no numbered records).

## 4. `backend/src/common/events.ts`

Nothing new. The module subscribes to the existing `PatientsMerged`.

---

## 5. `frontend/shared/config/navigation.ts`

Import `Stethoscope` from `lucide-react` if not imported already (or `HeartPulse`). In the clinical group
(next to ICU / OT / Nursing):

```ts
      { href: "/specialty", label: "Specialty clinics", icon: Stethoscope, description: "Antenatal care, dialysis sessions and physiotherapy plans", permission: "specialty.read" },
```

---

## 6. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Specialty
```

Just before `components:` (end of `paths:`):

```yaml
  /specialty/anc/pregnancies:
    get:
      tags: [ Specialty ]
      summary: Pregnancies under antenatal care, with their visits
      description: 'Permission: specialty.read. Search by patient name or MRN. With patientId the read is audited against the patient.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ ONGOING, DELIVERED, CLOSED ] } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ edd, -edd, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/Pregnancy' } }
    post:
      tags: [ Specialty ]
      summary: Start an antenatal record for a patient
      description: |
        Permission: specialty.manage.
        EDD defaults to LMP + 280 days. 422 PREGNANCY_ONGOING (the patient already has one),
        NOT_FEMALE, PATIENT_DECEASED, OBSTETRIC_COUNTS (para + abortions > gravida - 1), INVALID_DATE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/PregnancyFields'
                - type: object
                  required: [ patientId, lmp ]
                  properties:
                    patientId: { type: string, format: uuid }
                    lmp: { type: string, format: date }
                    edd: { type: string, format: date, nullable: true, description: Leave out for LMP + 280 days }
      responses:
        '201':
          description: Started
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/Pregnancy' } } }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/anc/pregnancies/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Specialty ]
      summary: One pregnancy with its visits
      description: 'Permission: specialty.read. Audited against the patient.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/Pregnancy' } } }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Specialty ]
      summary: Edit an ongoing pregnancy, correct its EDD, or mark it delivered or closed
      description: |
        Permission: specialty.manage.
        A status other than ONGOING ends it (endedOn defaults to today); it then cannot be changed.
        422 PREGNANCY_ENDED, ENTERED_IN_ERROR, OBSTETRIC_COUNTS, INVALID_DATE. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/PregnancyFields'
                - type: object
                  required: [ version, edd, status ]
                  properties:
                    version: { type: integer }
                    edd: { type: string, format: date }
                    status: { type: string, enum: [ ONGOING, DELIVERED, CLOSED ] }
                    endedOn: { type: string, format: date, nullable: true }
                    outcomeNote: { type: string, nullable: true, maxLength: 500 }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/Pregnancy' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/anc/pregnancies/{id}/error:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Specialty ]
      summary: Mark a pregnancy record entered in error
      description: 'Permission: specialty.manage. It is kept, struck out. 422 ALREADY_IN_ERROR. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/SpecialtyMarkError' }
      responses:
        '200':
          description: Marked
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/Pregnancy' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/anc/pregnancies/{id}/visits:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Specialty ]
      summary: Record an antenatal visit
      description: |
        Permission: specialty.manage.
        Gestational age is worked out from the EDD. BP of 140/90 or above is flagged (highBp).
        422 PREGNANCY_ENDED, ENTERED_IN_ERROR, INVALID_DATE (future, or before the LMP).
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ visitDate ]
              properties:
                visitDate: { type: string, format: date }
                bpSystolic: { type: integer, nullable: true, minimum: 50, maximum: 300 }
                bpDiastolic: { type: integer, nullable: true, minimum: 30, maximum: 200, description: Required with bpSystolic }
                weightKg: { type: number, nullable: true }
                fundalHeightCm: { type: integer, nullable: true }
                fetalHeartRate: { type: integer, nullable: true }
                presentation: { type: string, nullable: true, enum: [ CEPHALIC, BREECH, TRANSVERSE, OBLIQUE, NOT_DETERMINED ] }
                oedema: { type: string, nullable: true, enum: [ NONE, MILD, MODERATE, SEVERE ] }
                note: { type: string, nullable: true, maxLength: 1000 }
      responses:
        '201':
          description: Recorded; the pregnancy with all its visits
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/Pregnancy' } } }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/anc/pregnancies/{id}/visits/{childId}/error:
    parameters:
      - $ref: '#/components/parameters/id'
      - { name: childId, in: path, required: true, schema: { type: string, format: uuid } }
    post:
      tags: [ Specialty ]
      summary: Mark an antenatal visit entered in error
      description: 'Permission: specialty.manage. 422 ALREADY_IN_ERROR. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/SpecialtyMarkError' }
      responses:
        '200':
          description: Marked
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/Pregnancy' } } }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/dialysis/sessions:
    get:
      tags: [ Specialty ]
      summary: Dialysis sessions, newest first
      description: 'Permission: specialty.read. Search by patient name or MRN; from/to filter the session date. With patientId the read is audited against the patient.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ sessionDate, -sessionDate ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/DialysisSession' } }
    post:
      tags: [ Specialty ]
      summary: Record a dialysis session
      description: |
        Permission: specialty.manage.
        nurseId defaults to you. 422 PATIENT_DECEASED, INVALID_DATE (future), UNKNOWN_NURSE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ patientId, sessionDate, accessType, preWeightKg ]
              properties:
                patientId: { type: string, format: uuid }
                sessionDate: { type: string, format: date }
                machine: { type: string, nullable: true, maxLength: 60 }
                accessType: { type: string, enum: [ AV_FISTULA, AV_GRAFT, CATHETER ] }
                preWeightKg: { type: number }
                postWeightKg: { type: number, nullable: true }
                preBpSystolic: { type: integer, nullable: true }
                preBpDiastolic: { type: integer, nullable: true }
                postBpSystolic: { type: integer, nullable: true }
                postBpDiastolic: { type: integer, nullable: true }
                ufGoalMl: { type: integer, nullable: true }
                ufRemovedMl: { type: integer, nullable: true }
                durationMinutes: { type: integer, nullable: true }
                heparinUnits: { type: integer, nullable: true }
                complications: { type: string, nullable: true, maxLength: 500 }
                nurseId: { type: string, format: uuid, nullable: true }
                note: { type: string, nullable: true, maxLength: 1000 }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/DialysisSession' } } }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/dialysis/sessions/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Specialty ]
      summary: One dialysis session
      description: 'Permission: specialty.read. Audited against the patient.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/DialysisSession' } } }
        '404': { $ref: '#/components/responses/Error' }
  /specialty/dialysis/sessions/{id}/error:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Specialty ]
      summary: Mark a dialysis session entered in error
      description: 'Permission: specialty.manage. 422 ALREADY_IN_ERROR. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/SpecialtyMarkError' }
      responses:
        '200':
          description: Marked
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/DialysisSession' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/physio/plans:
    get:
      tags: [ Specialty ]
      summary: Physiotherapy plans, with their sessions
      description: 'Permission: specialty.read. Search by patient name or MRN. With patientId the read is audited against the patient.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ ACTIVE, COMPLETED, DISCONTINUED ] } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ startDate, -startDate, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/PhysioPlan' } }
    post:
      tags: [ Specialty ]
      summary: Start a physiotherapy plan for a patient
      description: 'Permission: specialty.manage. 422 PATIENT_DECEASED.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/PhysioPlanFields'
                - type: object
                  required: [ patientId, startDate ]
                  properties:
                    patientId: { type: string, format: uuid }
                    startDate: { type: string, format: date }
      responses:
        '201':
          description: Started
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/PhysioPlan' } } }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/physio/plans/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Specialty ]
      summary: One physiotherapy plan with its sessions
      description: 'Permission: specialty.read. Audited against the patient.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/PhysioPlan' } } }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Specialty ]
      summary: Edit a plan, or mark it completed or discontinued
      description: 'Permission: specialty.manage. 422 ENTERED_IN_ERROR. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/PhysioPlanFields'
                - type: object
                  required: [ version, status ]
                  properties:
                    version: { type: integer }
                    status: { type: string, enum: [ ACTIVE, COMPLETED, DISCONTINUED ] }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/PhysioPlan' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/physio/plans/{id}/error:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Specialty ]
      summary: Mark a physiotherapy plan entered in error
      description: 'Permission: specialty.manage. 422 ALREADY_IN_ERROR. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/SpecialtyMarkError' }
      responses:
        '200':
          description: Marked
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/PhysioPlan' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/physio/plans/{id}/sessions:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Specialty ]
      summary: Record a physiotherapy session
      description: 'Permission: specialty.manage. 422 PLAN_CLOSED (not active), ENTERED_IN_ERROR, INVALID_DATE (future, or before the plan started).'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ sessionDate, modalities ]
              properties:
                sessionDate: { type: string, format: date }
                modalities: { type: string, minLength: 2, maxLength: 500 }
                exercises: { type: string, nullable: true, maxLength: 1000 }
                painBefore: { type: integer, nullable: true, minimum: 0, maximum: 10 }
                painAfter: { type: integer, nullable: true, minimum: 0, maximum: 10 }
                note: { type: string, nullable: true, maxLength: 1000 }
      responses:
        '201':
          description: Recorded; the plan with all its sessions
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/PhysioPlan' } } }
        '422': { $ref: '#/components/responses/Error' }
  /specialty/physio/plans/{id}/sessions/{childId}/error:
    parameters:
      - $ref: '#/components/parameters/id'
      - { name: childId, in: path, required: true, schema: { type: string, format: uuid } }
    post:
      tags: [ Specialty ]
      summary: Mark a physiotherapy session entered in error
      description: 'Permission: specialty.manage. 422 ALREADY_IN_ERROR. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/SpecialtyMarkError' }
      responses:
        '200':
          description: Marked
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/PhysioPlan' } } }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (end of `components: schemas:`):

```yaml
    SpecialtyMarkError:
      type: object
      required: [ version, reason ]
      properties:
        version: { type: integer }
        reason: { type: string, minLength: 3, maxLength: 300 }

    Gestation:
      type: object
      nullable: true
      required: [ weeks, days, totalDays ]
      properties:
        weeks: { type: integer }
        days: { type: integer }
        totalDays: { type: integer }

    PregnancyFields:
      type: object
      required: [ gravida, para, living, abortions ]
      properties:
        gravida: { type: integer, minimum: 1, maximum: 20 }
        para: { type: integer, minimum: 0, maximum: 20 }
        living: { type: integer, minimum: 0, maximum: 20 }
        abortions: { type: integer, minimum: 0, maximum: 20 }
        riskFlags:
          type: array
          items: { type: string, enum: [ PREVIOUS_CSECTION, HYPERTENSION, GESTATIONAL_DIABETES, DIABETES, ANAEMIA, MULTIPLE_PREGNANCY, PREVIOUS_STILLBIRTH, RH_NEGATIVE, ELDERLY_PRIMI, TEENAGE, THYROID, OTHER ] }
        note: { type: string, nullable: true, maxLength: 500 }

    AncVisit:
      type: object
      required: [ id, visitDate, gestation, bpSystolic, bpDiastolic, highBp, weightKg, fundalHeightCm, fetalHeartRate, presentation, oedema, note, recordedByName, enteredInError, errorReason, errorAt, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        visitDate: { type: string, format: date }
        gestation: { $ref: '#/components/schemas/Gestation' }
        bpSystolic: { type: integer, nullable: true }
        bpDiastolic: { type: integer, nullable: true }
        highBp: { type: boolean, description: BP 140/90 or above }
        weightKg: { type: number, nullable: true }
        fundalHeightCm: { type: integer, nullable: true }
        fetalHeartRate: { type: integer, nullable: true }
        presentation: { type: string, nullable: true }
        oedema: { type: string, nullable: true }
        note: { type: string, nullable: true }
        recordedByName: { type: string, nullable: true }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    Pregnancy:
      type: object
      required: [ id, patient, lmp, edd, eddCorrected, gravida, para, living, abortions, riskFlags, status, endedOn, outcomeNote, note, gestationToday, visitCount, lastVisitDate, highBpVisits, enteredInError, errorReason, errorAt, createdAt, version, visits ]
      properties:
        id: { type: string, format: uuid }
        patient: { $ref: '#/components/schemas/PatientRef' }
        lmp: { type: string, format: date }
        edd: { type: string, format: date }
        eddCorrected: { type: boolean, description: EDD differs from LMP + 280 days }
        gravida: { type: integer }
        para: { type: integer }
        living: { type: integer }
        abortions: { type: integer }
        riskFlags: { type: array, items: { type: string } }
        status: { type: string, enum: [ ONGOING, DELIVERED, CLOSED ] }
        endedOn: { type: string, format: date, nullable: true }
        outcomeNote: { type: string, nullable: true }
        note: { type: string, nullable: true }
        gestationToday: { $ref: '#/components/schemas/Gestation' }
        visitCount: { type: integer, description: Visits not in error }
        lastVisitDate: { type: string, format: date, nullable: true }
        highBpVisits: { type: integer }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
        visits: { type: array, items: { $ref: '#/components/schemas/AncVisit' } }

    DialysisSession:
      type: object
      required: [ id, patient, sessionDate, machine, accessType, preWeightKg, postWeightKg, weightLossKg, preBpSystolic, preBpDiastolic, postBpSystolic, postBpDiastolic, ufGoalMl, ufRemovedMl, durationMinutes, heparinUnits, complications, nurse, note, enteredInError, errorReason, errorAt, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        patient: { $ref: '#/components/schemas/PatientRef' }
        sessionDate: { type: string, format: date }
        machine: { type: string, nullable: true }
        accessType: { type: string, enum: [ AV_FISTULA, AV_GRAFT, CATHETER ] }
        preWeightKg: { type: number }
        postWeightKg: { type: number, nullable: true }
        weightLossKg: { type: number, nullable: true, description: Pre minus post weight }
        preBpSystolic: { type: integer, nullable: true }
        preBpDiastolic: { type: integer, nullable: true }
        postBpSystolic: { type: integer, nullable: true }
        postBpDiastolic: { type: integer, nullable: true }
        ufGoalMl: { type: integer, nullable: true }
        ufRemovedMl: { type: integer, nullable: true }
        durationMinutes: { type: integer, nullable: true }
        heparinUnits: { type: integer, nullable: true }
        complications: { type: string, nullable: true }
        nurse:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        note: { type: string, nullable: true }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    PhysioPlanFields:
      type: object
      required: [ diagnosis, goals, frequency, plannedSessions ]
      properties:
        diagnosis: { type: string, minLength: 2, maxLength: 300 }
        goals: { type: string, minLength: 2, maxLength: 1000 }
        frequency: { type: string, minLength: 2, maxLength: 60, example: 3 times a week }
        plannedSessions: { type: integer, minimum: 1, maximum: 200 }
        note: { type: string, nullable: true, maxLength: 500 }

    PhysioSession:
      type: object
      required: [ id, sessionDate, modalities, exercises, painBefore, painAfter, note, recordedByName, enteredInError, errorReason, errorAt, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        sessionDate: { type: string, format: date }
        modalities: { type: string }
        exercises: { type: string, nullable: true }
        painBefore: { type: integer, nullable: true }
        painAfter: { type: integer, nullable: true }
        note: { type: string, nullable: true }
        recordedByName: { type: string, nullable: true }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    PhysioPlan:
      type: object
      required: [ id, patient, diagnosis, goals, frequency, plannedSessions, sessionsDone, startDate, status, note, enteredInError, errorReason, errorAt, createdAt, version, sessions ]
      properties:
        id: { type: string, format: uuid }
        patient: { $ref: '#/components/schemas/PatientRef' }
        diagnosis: { type: string }
        goals: { type: string }
        frequency: { type: string }
        plannedSessions: { type: integer }
        sessionsDone: { type: integer, description: Sessions not in error }
        startDate: { type: string, format: date }
        status: { type: string, enum: [ ACTIVE, COMPLETED, DISCONTINUED ] }
        note: { type: string, nullable: true }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
        sessions: { type: array, items: { $ref: '#/components/schemas/PhysioSession' } }
```

---

## 7. Other modules

Nothing needed. Uses `patientsService.brief/briefs/search`, `usersService.names`, `settingsService.getHospitalSummary`.

## 8. Docs (`docs/features.md`)

Add or change the specialty row(s) to:

| Specialty clinics: antenatal care, dialysis, physiotherapy | v1 (built, `specialty` module: pregnancy record with EDD from LMP and gestational age per visit, BP 140/90 flag; dialysis sessions with weight loss; physio plans with sessions done of planned; entries marked entered in error, never deleted) | Doctors, nurses |

## 9. Env

None.

## Left for polish

- Edit an existing ANC visit / dialysis session / physio session (today: mark in error and record again).
- Physio plan edit form and pregnancy edit form beyond status changes (API supports full edits; UI offers end-pregnancy and plan status only).
- Nurse picker on dialysis (API takes `nurseId`; UI records the current user).
- Patient profile tab for specialty records; charts (BP / weight / fundal height trend, pain trend).
- Billing charges for dialysis or physio sessions (none raised).
- Frontend screen tests (only schema tests are written; no money or stock changes here).

## Verification

- Backend: `npx prisma validate` OK, `npx prisma generate` OK. `npx tsc --noEmit`: only errors in our files
  are `specialty.read` / `specialty.manage` not yet in `Permission` (`specialty.routes.ts`), fixed by section 2.
  `npx vitest run src/modules/specialty`: 16 passed.
- Frontend: `npx tsc --noEmit`: only `features/specialty/contract-check.ts` fails (schemas not yet in
  openapi.d.ts), fixed by section 6 plus `npm run gen:api`. `npx eslint`: 0 errors, 3 warnings
  (`react-hooks/incompatible-library` on React Hook Form `watch()`, used for the EDD hint, high-BP alert and
  weight-loss hint). `npx vitest run features/specialty`: 5 passed.
- Not run: `routes.test.ts` (it needs sections 1, 2 and 6 pasted first).
