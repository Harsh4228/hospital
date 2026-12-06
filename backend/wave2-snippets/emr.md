# EMR module: entries for the shared files

The `emr` module (backend `src/modules/emr`, schema `emr.prisma`, migration `20261206430000_emr`,
frontend `features/emr` and `app/(dashboard)/emr`) is built but does not edit shared files. Paste
the blocks below. Until then, backend `tsc` fails only on the two permission strings in
`emr.routes.ts`, and frontend `contract-check.ts` fails until `openapi.yaml` has the schemas and
`npm run gen:api` is run.

After pasting: `npm run db:seed` (permissions and role bundles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the route imports:

```ts
import { emrRoutes } from './modules/emr/emr.routes.ts';
```

With the event-registration imports:

```ts
import { registerEmrPatientsMerged } from './modules/emr/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(emrRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerEmrPatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'emr.read': { module: 'emr', description: 'View a patient\'s clinical summary and problem list (audited as a read of the patient record)' },
  'emr.problems.manage': { module: 'emr', description: 'Add, edit and resolve problems on a patient\'s problem list, and mark one entered in error' },
```

Default roles (`DEFAULT_ROLES`), add to existing roles:

- `doctor`: `'emr.read'`, `'emr.problems.manage'`
- `nurse`: `'emr.read'`

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

None.

## 4. `backend/src/common/events.ts`

None. emr subscribes to the existing `PatientsMerged` event (`events/patients-merged.ts`).

---

## 5. `frontend/shared/config/navigation.ts`

Import `NotebookText` from `lucide-react`. In the "Patients" group, after "Patients":

```ts
      { href: "/emr", label: "Clinical summary", icon: NotebookText, description: "A patient's allergies, problems, visits, results and vitals", permission: "emr.read" },
```

---

## 6. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: EMR
```

Paths, just before `components:`:

```yaml
  /emr/patients/{patientId}/summary:
    parameters:
      - { name: patientId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ EMR ]
      summary: A patient's clinical summary
      description: |
        Permission: emr.read. Audited as a read of the patient's record.
        Allergies, active problems, recent OPD visits, admissions, verified lab results and vitals.
        A part that another module could not supply (or the caller may not see) is null; the rest still shows.
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/EmrSummary' }
        '404': { $ref: '#/components/responses/Error' }
  /emr/patients/{patientId}/problems:
    parameters:
      - { name: patientId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ EMR ]
      summary: The patient's problem list
      description: 'Permission: emr.read. Audited. Search by title or ICD-10 code. Usual order: active first, entries in error last, newest onset first.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ ACTIVE, RESOLVED ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ onsetDate, -onsetDate, title, -title, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/EmrProblem' } }
    post:
      tags: [ EMR ]
      summary: Add a problem
      description: 'Permission: emr.problems.manage. A RESOLVED problem needs resolvedDate (not before onsetDate). The ICD-10 code is free text, stored upper-case.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/EmrProblemInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/EmrProblem' }
        '400': { $ref: '#/components/responses/Error' }
  /emr/patients/{patientId}/problems/{problemId}:
    parameters:
      - { name: patientId, in: path, required: true, schema: { type: string, format: uuid } }
      - { name: problemId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ EMR ]
      summary: One problem
      description: 'Permission: emr.read. Audited.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/EmrProblem' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ EMR ]
      summary: Edit, resolve or reopen a problem
      description: 'Permission: emr.problems.manage. Send the version you loaded; 409 STALE_RECORD if someone saved first. An entry marked in error cannot be edited (404).'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/EmrProblemInput'
                - type: object
                  required: [ version, status ]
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
                  data: { $ref: '#/components/schemas/EmrProblem' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
  /emr/patients/{patientId}/problems/{problemId}/entered-in-error:
    parameters:
      - { name: patientId, in: path, required: true, schema: { type: string, format: uuid } }
      - { name: problemId, in: path, required: true, schema: { type: string, format: uuid } }
    post:
      tags: [ EMR ]
      summary: Mark a problem as entered in error
      description: 'Permission: emr.problems.manage. Never deleted: it stays on the list, struck out, with the reason. 409 when the version is stale.'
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
          description: Marked
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/EmrProblem' }
        '409': { $ref: '#/components/responses/Error' }
```

Schemas, at the end of the file (under `components: schemas:`):

```yaml
    EmrProblemInput:
      type: object
      required: [ title ]
      properties:
        title: { type: string, minLength: 2, maxLength: 200 }
        icd10Code: { type: string, nullable: true, maxLength: 20 }
        onsetDate: { type: string, format: date, nullable: true }
        status: { type: string, enum: [ ACTIVE, RESOLVED ], default: ACTIVE }
        resolvedDate: { type: string, format: date, nullable: true }
        notes: { type: string, nullable: true, maxLength: 2000 }
    EmrProblem:
      type: object
      required: [ id, patientId, title, icd10Code, onsetDate, status, resolvedDate, notes, enteredInError, errorReason, errorAt, errorByName, recordedByName, createdAt, updatedAt, version ]
      properties:
        id: { type: string, format: uuid }
        patientId: { type: string, format: uuid }
        title: { type: string }
        icd10Code: { type: string, nullable: true }
        onsetDate: { type: string, format: date, nullable: true }
        status: { type: string, enum: [ ACTIVE, RESOLVED ] }
        resolvedDate: { type: string, format: date, nullable: true }
        notes: { type: string, nullable: true }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        errorByName: { type: string, nullable: true }
        recordedByName: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        updatedAt: { type: string, format: date-time }
        version: { type: integer }
    EmrSummary:
      type: object
      required: [ patient, allergies, activeProblems, opdVisits, admissions, labResults, vitals ]
      properties:
        patient:
          type: object
          required: [ id, mrn, fullName, gender, dateOfBirth, deceasedAt ]
          properties:
            id: { type: string, format: uuid }
            mrn: { type: string }
            fullName: { type: string }
            gender: { type: string, nullable: true }
            dateOfBirth: { type: string, format: date }
            deceasedAt: { type: string, format: date-time, nullable: true }
        allergies: { type: array, nullable: true, items: { type: string } }
        activeProblems: { type: array, items: { $ref: '#/components/schemas/EmrProblem' } }
        opdVisits:
          type: array
          nullable: true
          items:
            type: object
            required: [ id, visitNumber, status, doctorName, startedAt, completedAt ]
            properties:
              id: { type: string, format: uuid }
              visitNumber: { type: string }
              status: { type: string, enum: [ IN_PROGRESS, COMPLETED ] }
              doctorName: { type: string, nullable: true }
              startedAt: { type: string, format: date-time }
              completedAt: { type: string, format: date-time, nullable: true }
        admissions:
          type: array
          nullable: true
          items:
            type: object
            required: [ id, admissionNumber, status, reason, doctorName, wardName, bedCode, admittedAt, dischargedAt ]
            properties:
              id: { type: string, format: uuid }
              admissionNumber: { type: string }
              status: { type: string }
              reason: { type: string, nullable: true }
              doctorName: { type: string }
              wardName: { type: string }
              bedCode: { type: string }
              admittedAt: { type: string, format: date-time }
              dischargedAt: { type: string, format: date-time, nullable: true }
        labResults:
          type: array
          nullable: true
          items:
            type: object
            required: [ orderId, orderNumber, verifiedAt, testName, parameterName, value, unit, referenceRange, flag ]
            properties:
              orderId: { type: string, format: uuid }
              orderNumber: { type: string }
              verifiedAt: { type: string, format: date-time, nullable: true }
              testName: { type: string }
              parameterName: { type: string }
              value: { type: string }
              unit: { type: string, nullable: true }
              referenceRange: { type: string, nullable: true }
              flag: { type: string, nullable: true, enum: [ NORMAL, L, H, LL, HH, null ] }
        vitals:
          type: array
          nullable: true
          items:
            type: object
            required: [ id, recordedAt, systolic, diastolic, pulse, respiratoryRate, temperatureC, spo2, weightKg ]
            properties:
              id: { type: string, format: uuid }
              recordedAt: { type: string, format: date-time }
              systolic: { type: integer, nullable: true }
              diastolic: { type: integer, nullable: true }
              pulse: { type: integer, nullable: true }
              respiratoryRate: { type: integer, nullable: true }
              temperatureC: { type: number, nullable: true }
              spo2: { type: integer, nullable: true }
              weightKg: { type: number, nullable: true }
```

---

## 7. Other modules

Nothing new is needed: the summary uses `patientsService.brief/allergies/listVitals`,
`opdService.list`, `ipdService.listAdmissions`, `labService.listOrders/getOrder`, all already
exported. Notes for their owners:

- Lab has no "recent verified results for a patient" call, so the summary calls `getOrder` for the
  last 3 verified orders (each audited by lab). A `labService.recentResults(ctx, patientId, limit)`
  would be one query and one audit row; emr would switch to it.
- Each part reads through the other module's own service, so it is also audited there (OPD, IPD,
  vitals list reads). If a part throws (for example a caller without lab access, or a module is
  down) that part is `null` and the page says it is unavailable.

---

## 8. Docs

`docs/features.md`, add to the module map:

```
| EMR | `emr` | problem list (clinical summary reads other modules) | + |
```

And a section (or rows under Patients):

```
| Problem list per patient (ICD-10 free text, onset, active/resolved, entered in error) | v1 (built) | Doctors |
| Patient clinical summary (allergies, problems, OPD, IPD, verified labs, vitals) | v1 (built) | Doctors, nurses |
```

## 9. Env

None.

## 10. Left for polish

- ICD-10 code lookup / picker (free text now).
- Problem history view (audit has the changes).
- Linking a problem to the OPD visit or admission it came from.
- A "Clinical summary" tab on the patient record page (`app/(dashboard)/patients/[id]/page.tsx`).
- `labService.recentResults` (see section 7).

## 11. Verification

- Backend: `npx prisma validate` ok, `npx prisma generate` ok. `npx tsc --noEmit`: the only errors in emr files are the 6 `emr.read` / `emr.problems.manage` Access errors in `emr.routes.ts` (fixed by section 2). `npx vitest run src/modules/emr`: 7 passed.
- Frontend: `npx next typegen` (route types for `/emr/[patientId]`), then `npx tsc --noEmit`: only `features/emr/contract-check.ts` fails, until section 6 is pasted and `npm run gen:api` is run. `npx eslint features/emr "app/(dashboard)/emr"`: clean. `npx vitest run features/emr`: 5 passed (schema tests; no screen test, per the integrator: screens here change no money or stock).
- `routes.test.ts` ("every route is documented") passes only after section 6 is in openapi.yaml.
- Backend: `npx prisma validate` ok, `npx prisma generate` ok. `npx tsc --noEmit`: the only errors in emr files are the 6 `emr.read` / `emr.problems.manage` Access errors in `emr.routes.ts` (fixed by section 2). `npx vitest run src/modules/emr`: 7 passed.
- Frontend: `npx next typegen` (route types for `/emr/[patientId]`), then `npx tsc --noEmit`: only `features/emr/contract-check.ts` fails, until section 6 is pasted and `npm run gen:api` is run. `npx eslint features/emr "app/(dashboard)/emr"`: clean. `npx vitest run features/emr`: 5 passed (schema tests; no screen test, per the integrator: these screens change no money or stock).
- `routes.test.ts` ("every route is documented") passes only after section 6 is in openapi.yaml.
