# cssd: paste-ready additions to shared files

Module: `backend/src/modules/cssd` (instrument sets, sterilisation cycles with chemical and
biological indicators, issue and return of sets to departments), schema
`backend/src/database/schema/cssd.prisma`, migration `20261206410000_cssd`, frontend
`features/cssd` and `app/(dashboard)/cssd` (sets board), `cssd/cycles`, `cssd/cycles/[id]`.

Re-read each shared file just before pasting; other sessions append to them too.

After pasting: `npm run db:deploy && npm run db:seed` (backend: tables, permissions, role bundles
and the `cssd_cycle` ID format), `npm run gen:api` (frontend), then `npm run typecheck` /
`npx tsc --noEmit`. Until then:
- `cssd.routes.ts` fails to type-check until the permissions are pasted (section 1);
- `cssd.service.ts` (`nextId(ctx, 'cssd_cycle', tx)`) fails until the ID format is pasted (section 3);
- `cssd/events/load-recalled.ts` fails until the event type is pasted (section 4);
- `features/cssd/contract-check.ts` fails until the openapi schemas are pasted and `gen:api` is run (section 5);
- `app/(dashboard)/cssd/cycles/[id]/page.tsx` (`PageProps<"/cssd/cycles/[id]">`) fails until Next
  regenerates `.next/types` (`npm run dev` or `npx next build` once).

---

## 1. `backend/src/modules/auth/permissions.ts`

### In `PERMISSIONS` (after the `ot.*` entries):

```ts
  'cssd.read': { module: 'cssd', description: 'View instrument sets, where they are, and sterilisation cycles with their indicator results' },
  'cssd.manage': { module: 'cssd', description: 'Add and edit instrument sets, start sterilisation cycles, record indicator results (a fail recalls the load), and issue and take back sets' },
```

### Role bundles (`DEFAULT_ROLES`)

`nurse` permissions (after `'ot.record'`):

```ts
      'cssd.read',
```

New role (after `blood_bank`):

```ts
  {
    key: 'cssd',
    name: 'CSSD',
    description: 'Central Sterile Services: instrument sets, sterilisation cycles, issue and return.',
    permissions: ['settings.read', 'cssd.read', 'cssd.manage'],
  },
```

`admin` gets everything through `ALL_PERMISSIONS`. (`settings.read` lets the CSSD role load the
department pickers through `GET /settings/departments`, which requires `settings.read`.)

---

## 2. `backend/src/app.ts`

Import (with the other route imports):

```ts
import { cssdRoutes } from './modules/cssd/cssd.routes.ts';
```

Routes (in the `v1.use(...)` list, after `v1.use(otRoutes);`):

```ts
  v1.use(cssdRoutes);
```

cssd holds no patient ids, so there is no `register...PatientsMerged()` handler.

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES` (after `surgery`):

```ts
  cssd_cycle: { label: 'Sterilisation cycle', prefix: 'CSSD', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

`npm run db:seed` creates the sequence row for each branch (`CSSD-2026-000001`).

---

## 4. `backend/src/common/events.ts`

The interface:

```ts
// A sterilisation load failed an indicator; every set of it went to "Needs reprocessing"
// (inside the recording transaction). issuedSets were out at a department at the time and may
// reach a patient: notifications can alert those departments.
export interface CssdLoadRecalledEvent {
  name: 'CssdLoadRecalled';
  cycleId: string;
  cycleNumber: string;
  setIds: string[];
  issuedSets: { setId: string; code: string; departmentId: string }[];
  branchId: string;
  hospitalId: string;
}
```

And in `DomainEvent`:

```ts
  | CssdLoadRecalledEvent
```

No subscriber yet (a notifications handler alerting the holding departments is a follow-up).

---

## 5. `backend/openapi.yaml`

### Tag (in `tags:`, after the last one):

```yaml
  - name: CSSD
```

### Paths (just before `components:`):

```yaml
  # ============================================================================
  # CSSD: instrument sets, sterilisation cycles, issue and return
  # ============================================================================

  /cssd/sets:
    get:
      tags: [ CSSD ]
      summary: Instrument sets with where each one is
      description: 'Permission: cssd.read. Active sets only unless includeInactive=true. Search by code or name. expired=true lists sterile sets past their sterile date (to be loaded again). Status AVAILABLE reads "Sterile", ISSUED "Issued", DIRTY "Returned (dirty)", IN_CYCLE "In cycle", NEEDS_REPROCESSING "Needs reprocessing".'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/CssdSetStatus' } }
        - { name: expired, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: includeInactive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: 'Column to sort by, with a leading - for descending. Without it: by code.', schema: { type: string, enum: [ code, -code, name, -name, sterileUntil, -sterileUntil, updatedAt, -updatedAt ] } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data, meta ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/CssdSet' } }
                  meta: { $ref: '#/components/schemas/PageMeta' }
    post:
      tags: [ CSSD ]
      summary: Add an instrument set
      description: 'Permission: cssd.manage. Code unique in the branch (409). A new set starts DIRTY: it must be sterilised before first use. sterileDays (default 30) is how long it stays sterile after a cycle. departmentId must be a department of the branch (422 DEPARTMENT_NOT_FOUND).'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CssdSetInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdSet' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /cssd/sets/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ CSSD ]
      summary: One set with its last 20 issues
      description: 'Permission: cssd.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdSetDetail' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ CSSD ]
      summary: Edit an instrument set
      description: 'Permission: cssd.manage. Status is not edited here; it moves by cycles, issue and return. A set issued or in a cycle cannot be marked not in use (422 SET_IN_USE). Optimistic locking: 409 STALE_RECORD. Changes are audited field by field.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/CssdSetUpdate'
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdSet' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /cssd/sets/{id}/issue:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CSSD ]
      summary: Issue a sterile set to a department
      description: 'Permission: cssd.manage. Only an AVAILABLE set (422 INVALID_STATUS_CHANGE) that is in use (422 SET_INACTIVE) and not past its sterile date (422 SET_EXPIRED). The department must be active in the branch (422 DEPARTMENT_NOT_FOUND). The issue records the cycle the set was sterilised in, so a later recall can be traced. Optimistic locking: 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - type: object
                  required: [ departmentId ]
                  properties:
                    departmentId: { type: string, format: uuid }
                    note: { type: [ string, 'null' ], maxLength: 300 }
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdSet' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /cssd/sets/{id}/return:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CSSD ]
      summary: Take a set back from a department
      description: 'Permission: cssd.manage. An ISSUED set comes back DIRTY and goes into the next cycle. A recalled set still at a department (NEEDS_REPROCESSING with issuedTo) comes back and stays NEEDS_REPROCESSING. Anything else: 422 INVALID_STATUS_CHANGE. Optimistic locking: 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - type: object
                  properties:
                    note: { type: [ string, 'null' ], maxLength: 300 }
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdSet' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /cssd/cycles:
    get:
      tags: [ CSSD ]
      summary: Sterilisation cycles, newest first
      description: 'Permission: cssd.read. Search by cycle number, steriliser or load number.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/CssdCycleStatus' } }
        - { name: sort, in: query, description: 'Column to sort by, with a leading - for descending. Without it: newest started first.', schema: { type: string, enum: [ startedAt, -startedAt, cycleNumber, -cycleNumber ] } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data, meta ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/CssdCycle' } }
                  meta: { $ref: '#/components/schemas/PageMeta' }
    post:
      tags: [ CSSD ]
      summary: Start a sterilisation cycle (load sets into a steriliser)
      description: 'Permission: cssd.manage. Numbered from the cssd_cycle ID format (CSSD-2026-000001). 1 to 50 sets, each in use and DIRTY, NEEDS_REPROCESSING (and back from the department) or AVAILABLE past its sterile date; otherwise 422 INVALID_STATUS_CHANGE with details.setId. A set changed by someone else meanwhile: 409. startedAt defaults to now, not in the future (422 FUTURE_TIME). The sets move to IN_CYCLE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CssdCycleInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdCycle' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /cssd/cycles/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ CSSD ]
      summary: One cycle with the sets of its load
      description: 'Permission: cssd.read. recalledAtDepartments counts recalled sets of a failed load still out at a department (a patient risk).'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdCycle' }
        '404': { $ref: '#/components/responses/Error' }

  /cssd/cycles/{id}/results:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CSSD ]
      summary: Record the end time and indicator results of a cycle
      description: 'Permission: cssd.manage. Only while IN_PROGRESS (422 CYCLE_CLOSED). A PASS or FAIL once recorded cannot change (422 INDICATOR_FINAL). Chemical PASS: the sets of the load become AVAILABLE, sterile until the end time plus each set''s sterileDays (end time defaults to now). Both PASS: the cycle is COMPLETED. Either FAIL: the cycle is FAILED and every set whose last cycle this is (in the cycle, sterile, or already issued) goes to NEEDS_REPROCESSING; issued sets keep issuedTo so they can be fetched, and a CssdLoadRecalled event is published. End not before the start (422 END_BEFORE_START) nor in the future (422 FUTURE_TIME). Optimistic locking: 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/CssdResultsInput'
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CssdCycle' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

### Schemas (at the end of `components.schemas`):

```yaml
    CssdSetStatus:
      type: string
      description: 'AVAILABLE "Sterile", ISSUED "Issued", DIRTY "Returned (dirty)", IN_CYCLE "In cycle", NEEDS_REPROCESSING "Needs reprocessing"'
      enum: [ AVAILABLE, ISSUED, DIRTY, IN_CYCLE, NEEDS_REPROCESSING ]

    CssdMethod:
      type: string
      description: 'STEAM, ETO (ethylene oxide) or PLASMA'
      enum: [ STEAM, ETO, PLASMA ]

    CssdIndicatorResult:
      type: string
      enum: [ PENDING, PASS, FAIL ]

    CssdCycleStatus:
      type: string
      description: 'FAILED: an indicator failed and the load was recalled'
      enum: [ IN_PROGRESS, COMPLETED, FAILED ]

    CssdRef:
      type: object
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }

    CssdContentItem:
      type: object
      required: [ name, quantity ]
      properties:
        name: { type: string, minLength: 1, maxLength: 120 }
        quantity: { type: integer, minimum: 1, maximum: 500 }

    CssdSetInput:
      type: object
      required: [ code, name ]
      properties:
        code: { type: string, minLength: 1, maxLength: 30, description: 'Stored upper case' }
        name: { type: string, minLength: 2, maxLength: 120 }
        contents: { type: array, maxItems: 200, items: { $ref: '#/components/schemas/CssdContentItem' } }
        departmentId: { type: [ string, 'null' ], format: uuid, description: 'Home department (settings)' }
        sterileDays: { type: integer, minimum: 1, maximum: 365, default: 30, description: 'Days a set stays sterile after its cycle ends' }
        isActive: { type: boolean, default: true }

    CssdSetUpdate:
      type: object
      properties:
        code: { type: string, minLength: 1, maxLength: 30 }
        name: { type: string, minLength: 2, maxLength: 120 }
        contents: { type: array, maxItems: 200, items: { $ref: '#/components/schemas/CssdContentItem' } }
        departmentId: { type: [ string, 'null' ], format: uuid }
        sterileDays: { type: integer, minimum: 1, maximum: 365 }
        isActive: { type: boolean }

    CssdSet:
      type: object
      required: [ id, code, name, contents, department, sterileDays, isActive, status, expired, sterileUntil, lastCycle, issuedTo, issuedAt, recalledAt, version, updatedAt ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        contents: { type: array, items: { $ref: '#/components/schemas/CssdContentItem' } }
        department:
          oneOf:
            - $ref: '#/components/schemas/CssdRef'
            - type: 'null'
        sterileDays: { type: integer }
        isActive: { type: boolean }
        status: { $ref: '#/components/schemas/CssdSetStatus' }
        expired: { type: boolean, description: 'AVAILABLE and past sterileUntil: cannot be issued' }
        sterileUntil: { type: [ string, 'null' ], format: date-time }
        lastCycle:
          oneOf:
            - type: object
              required: [ id, cycleNumber ]
              properties:
                id: { type: string, format: uuid }
                cycleNumber: { type: string }
            - type: 'null'
        issuedTo:
          description: 'Department holding the set: while ISSUED, or a recalled set not yet taken back'
          oneOf:
            - $ref: '#/components/schemas/CssdRef'
            - type: 'null'
        issuedAt: { type: [ string, 'null' ], format: date-time }
        recalledAt: { type: [ string, 'null' ], format: date-time }
        version: { type: integer }
        updatedAt: { type: string, format: date-time }

    CssdIssue:
      type: object
      required: [ id, department, cycleNumber, issuedAt, issuedByName, returnedAt, returnedByName, note ]
      properties:
        id: { type: string, format: uuid }
        department: { $ref: '#/components/schemas/CssdRef' }
        cycleNumber: { type: [ string, 'null' ], description: 'Cycle the set was sterilised in' }
        issuedAt: { type: string, format: date-time }
        issuedByName: { type: [ string, 'null' ] }
        returnedAt: { type: [ string, 'null' ], format: date-time }
        returnedByName: { type: [ string, 'null' ] }
        note: { type: [ string, 'null' ] }

    CssdSetDetail:
      allOf:
        - $ref: '#/components/schemas/CssdSet'
        - type: object
          required: [ issues ]
          properties:
            issues: { type: array, items: { $ref: '#/components/schemas/CssdIssue' } }

    CssdCycleInput:
      type: object
      required: [ sterilizerName, loadNumber, method, setIds ]
      properties:
        sterilizerName: { type: string, minLength: 1, maxLength: 80 }
        loadNumber: { type: string, minLength: 1, maxLength: 40 }
        method: { $ref: '#/components/schemas/CssdMethod' }
        startedAt: { type: string, format: date-time, description: 'Default: now' }
        setIds: { type: array, minItems: 1, maxItems: 50, uniqueItems: true, items: { type: string, format: uuid } }
        note: { type: [ string, 'null' ], maxLength: 500 }

    CssdResultsInput:
      type: object
      properties:
        chemicalResult: { $ref: '#/components/schemas/CssdIndicatorResult' }
        biologicalResult: { $ref: '#/components/schemas/CssdIndicatorResult' }
        endedAt: { type: [ string, 'null' ], format: date-time }
        note: { type: [ string, 'null' ], maxLength: 500 }

    CssdCycleSet:
      type: object
      required: [ id, code, name, status, expired, movedOn, issuedTo ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        status: { $ref: '#/components/schemas/CssdSetStatus' }
        expired: { type: boolean }
        movedOn: { type: boolean, description: 'Loaded again in a later cycle; status belongs to that cycle' }
        issuedTo:
          oneOf:
            - $ref: '#/components/schemas/CssdRef'
            - type: 'null'

    CssdCycle:
      type: object
      required: [ id, cycleNumber, sterilizerName, loadNumber, method, status, startedAt, endedAt, chemicalResult, biologicalResult, note, failedAt, sets, recalledAtDepartments, version ]
      properties:
        id: { type: string, format: uuid }
        cycleNumber: { type: string, example: CSSD-2026-000001 }
        sterilizerName: { type: string }
        loadNumber: { type: string }
        method: { $ref: '#/components/schemas/CssdMethod' }
        status: { $ref: '#/components/schemas/CssdCycleStatus' }
        startedAt: { type: string, format: date-time }
        endedAt: { type: [ string, 'null' ], format: date-time }
        chemicalResult: { $ref: '#/components/schemas/CssdIndicatorResult' }
        biologicalResult: { $ref: '#/components/schemas/CssdIndicatorResult' }
        note: { type: [ string, 'null' ] }
        failedAt: { type: [ string, 'null' ], format: date-time }
        sets: { type: array, items: { $ref: '#/components/schemas/CssdCycleSet' } }
        recalledAtDepartments: { type: integer, description: 'Recalled sets of this failed load still out at a department' }
        version: { type: integer }
```

---

## 6. `frontend/shared/config/navigation.ts`

Import (in the lucide-react import list; `SprayCan` exists in the installed lucide-react,
`dist/esm/icons/spray-can.mjs`, and so does `History`, `dist/esm/icons/history.mjs`):

```ts
  SprayCan,
  History,
```

Items (in the "Inpatient care" group, after the `/ot/theatres` entry):

```ts
      { href: "/cssd", label: "Instrument sets", icon: SprayCan, description: "Sterile sets on the shelf, issued, returned and in cycle", permission: "cssd.read" },
      { href: "/cssd/cycles", label: "Steriliser cycles", icon: History, description: "Autoclave loads and their indicator results; a fail recalls the load", permission: "cssd.read" },
```
