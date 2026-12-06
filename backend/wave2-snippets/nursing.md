# nursing: paste-ready additions to shared files

Module: `backend/src/modules/nursing` (shift handover in SBAR, intake/output chart), schema
`backend/src/database/schema/nursing.prisma`, migration `20261206240000_nursing`, frontend
`features/nursing` and `app/(dashboard)/nursing/handover`, `nursing/intake-output`.
Nurse tasks (`GET /nursing/tasks`, `nursing.tasks.read`, emergency module) are untouched.

Re-read each shared file just before pasting; other sessions append to them too. No changes to
`settings/id-formats.ts` are needed (nursing has no human-readable numbers).

After pasting: `npm run db:deploy && npm run db:seed` (backend), `npm run gen:api` (frontend),
then `npm run typecheck` / `npx tsc --noEmit`. Until the permissions are pasted, `nursing.routes.ts`
does not type-check; until the openapi schemas are pasted, `features/nursing/contract-check.ts`
does not.

---

## 1. `backend/src/modules/auth/permissions.ts`

### In `PERMISSIONS` (after `'nursing.tasks.read'`):

```ts
  'nursing.read': { module: 'nursing', description: 'View shift handovers and intake/output charts of admitted patients (audited)' },
  'nursing.handover.manage': { module: 'nursing', description: 'Write SBAR shift handovers, change your own until acknowledged, and acknowledge handovers given to you' },
  'nursing.io.chart': { module: 'nursing', description: 'Chart intake and output; mark entries entered in error' },
```

### Role bundles

`doctor` permissions (after `'nursing.tasks.read'` or at the end of the list):

```ts
      'nursing.read',
```

`nurse` permissions (after `'nursing.tasks.read'`):

```ts
      'nursing.read',
      'nursing.handover.manage',
      'nursing.io.chart',
```

`management` permissions (after `'ipd.read'`):

```ts
      'nursing.read',
```

Admin gets them through `ALL_PERMISSIONS`.

---

## 2. `backend/src/app.ts`

Imports (with the other module imports):

```ts
import { nursingRoutes } from './modules/nursing/nursing.routes.ts';
import { registerNursingPatientsMerged } from './modules/nursing/index.ts';
```

Routes (in the `v1.use(...)` list, after `v1.use(emergencyRoutes);` or at the end of the list):

```ts
  v1.use(nursingRoutes);
```

`GET /nursing/tasks` (emergency) and the nursing routes do not overlap: nursing registers only
`/nursing/handovers/...` and `/nursing/admissions/...`.

Merge handlers (with the other `register...PatientsMerged()` calls):

```ts
  registerNursingPatientsMerged();
```

---

## 3. `backend/openapi.yaml`

### Tag (in `tags:`, after the last one):

```yaml
  - name: Nursing
```

### Paths (just before `components:`):

```yaml
  # ============================================================================
  # Nursing: shift handover (SBAR) and intake/output. Nurse tasks are under Emergency.
  # ============================================================================

  /nursing/handovers/ward:
    get:
      tags: [ Nursing ]
      summary: Ward handover list
      description: 'Permission: nursing.read. Patients lying in one ward now, each with their latest handover and whether the running shift''s handover is written. Omitted wardId: the first active ward. Each patient listed is audited as a read of their record. Shift times are hospital local time.'
      parameters:
        - { name: wardId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/WardHandoverList' }
        '404': { $ref: '#/components/responses/Error' }

  /nursing/handovers/receivers:
    get:
      tags: [ Nursing ]
      summary: Staff who can take over a handover
      description: 'Permission: nursing.handover.manage. Active logins on this branch holding nursing.handover.manage, without the caller.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/NursingStaffRef' } }

  /nursing/handovers/mine:
    get:
      tags: [ Nursing ]
      summary: Handovers waiting for my acknowledgement
      description: 'Permission: nursing.handover.manage. Handovers given to the caller and not yet acknowledged, oldest first (at most 100). Each is audited as a read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/NursingPendingHandover' } }

  /nursing/handovers/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Nursing ]
      summary: One handover
      description: 'Permission: nursing.read. Audited as a read of the patient record.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/NursingHandover' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Nursing ]
      summary: Change a handover not yet acknowledged
      description: 'Permission: nursing.handover.manage. Only the nurse who wrote it (403), only until acknowledged (422 ALREADY_ACKNOWLEDGED), only while the patient is admitted (422 NOT_ADMITTED). Optimistic locking: 409 STALE_RECORD. Changes are audited field by field.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/NursingHandoverUpdate'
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
                  data: { $ref: '#/components/schemas/NursingHandover' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '403': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /nursing/handovers/{id}/acknowledge:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Nursing ]
      summary: Acknowledge a handover given to me
      description: 'Permission: nursing.handover.manage. Only the receiver (403), once (422 ALREADY_ACKNOWLEDGED). Until then the handover reads "Waiting for acknowledgement" (status WAITING). Optimistic locking: 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/Versioned' }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/NursingHandover' }
        '403': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /nursing/admissions/{admissionId}/handovers:
    parameters:
      - { name: admissionId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ Nursing ]
      summary: Handovers of one admission, newest shift first
      description: 'Permission: nursing.read. Paginated. Audited as a read of the patient record.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                allOf:
                  - $ref: '#/components/schemas/PageMeta'
                  - type: object
                    properties:
                      data: { type: array, items: { $ref: '#/components/schemas/NursingHandover' } }
        '404': { $ref: '#/components/responses/Error' }
    post:
      tags: [ Nursing ]
      summary: Write the SBAR handover for a shift
      description: 'Permission: nursing.handover.manage. Handed by the caller to receivedById, who must hold nursing.handover.manage on this branch (422 RECEIVER_NOT_ALLOWED) and not be the caller (422 SELF_HANDOVER). Shift defaults to the one running now (Morning 08:00-14:00, Evening 14:00-20:00, Night 20:00-08:00, hospital time; a night belongs to the date it starts). One per admission per shift (422 HANDOVER_EXISTS, details.handoverId). Not a shift still to come (422 FUTURE_SHIFT) or over 2 days back (422 TOO_LATE). Open admissions only (422 NOT_ADMITTED).'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/NursingHandoverInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/NursingHandover' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /nursing/admissions/{admissionId}/intake-output:
    parameters:
      - { name: admissionId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ Nursing ]
      summary: One day of the intake/output chart
      description: 'Permission: nursing.read. The local day from 00:00 to 24:00 in the hospital time zone (default today), with totals by route and the balance (intake minus output) of entries not entered in error. Entries in error are returned, flagged. Audited as a read of the patient record.'
      parameters:
        - { name: date, in: query, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/IoChart' }
        '404': { $ref: '#/components/responses/Error' }
    post:
      tags: [ Nursing ]
      summary: Chart one intake or output
      description: 'Permission: nursing.io.chart. INTAKE routes ORAL, IV, TUBE; OUTPUT routes URINE, DRAIN, VOMIT, STOOL (400 otherwise). Volume 1 to 5000 ml. Not in the future (422 FUTURE_TIME) or over 48 hours ago (422 TOO_LATE). Open admissions only (422 NOT_ADMITTED).'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/IoEntryInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/IoEntry' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }

  /nursing/admissions/{admissionId}/intake-output/{entryId}/entered-in-error:
    parameters:
      - { name: admissionId, in: path, required: true, schema: { type: string, format: uuid } }
      - { name: entryId, in: path, required: true, schema: { type: string, format: uuid } }
    post:
      tags: [ Nursing ]
      summary: Mark an intake/output entry entered in error
      description: 'Permission: nursing.io.chart. Never deleted: the entry stays on the chart with the reason and leaves the totals. Once only (422 ALREADY_IN_ERROR). Optimistic locking: 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - type: object
                  required: [ reason ]
                  properties:
                    reason: { type: string, minLength: 3, maxLength: 300 }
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
                  data: { $ref: '#/components/schemas/IoEntry' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

### Schemas (at the end of `components.schemas`):

```yaml
    NursingShift:
      type: string
      description: 'MORNING 08:00-14:00, EVENING 14:00-20:00, NIGHT 20:00-08:00 (hospital time)'
      enum: [ MORNING, EVENING, NIGHT ]

    NursingStaffRef:
      type: object
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid, description: Login (user) id }
        name: { type: string }

    NursingHandoverInput:
      type: object
      required: [ receivedById, situation, background, assessment, recommendation ]
      properties:
        shift: { $ref: '#/components/schemas/NursingShift' }
        shiftDate: { type: string, format: date, description: 'Local date the shift starts on. Default: that of the running shift.' }
        receivedById: { type: string, format: uuid }
        situation: { type: string, minLength: 3, maxLength: 2000 }
        background: { type: string, minLength: 3, maxLength: 2000 }
        assessment: { type: string, minLength: 3, maxLength: 2000 }
        recommendation: { type: string, minLength: 3, maxLength: 2000 }

    NursingHandoverUpdate:
      type: object
      properties:
        receivedById: { type: string, format: uuid }
        situation: { type: string, minLength: 3, maxLength: 2000 }
        background: { type: string, minLength: 3, maxLength: 2000 }
        assessment: { type: string, minLength: 3, maxLength: 2000 }
        recommendation: { type: string, minLength: 3, maxLength: 2000 }

    NursingHandover:
      type: object
      required: [ id, admissionId, patientId, shift, shiftLabel, shiftDate, wardName, bedCode, situation, background, assessment, recommendation, handedBy, receivedBy, status, acknowledgedAt, createdAt, updatedAt, version ]
      properties:
        id: { type: string, format: uuid }
        admissionId: { type: string, format: uuid }
        patientId: { type: string, format: uuid }
        shift: { $ref: '#/components/schemas/NursingShift' }
        shiftLabel: { type: string, example: Morning 08:00 to 14:00 }
        shiftDate: { type: string, format: date }
        wardName: { type: string, description: Ward when it was written }
        bedCode: { type: string, description: Bed when it was written }
        situation: { type: string }
        background: { type: string }
        assessment: { type: string }
        recommendation: { type: string }
        handedBy: { $ref: '#/components/schemas/NursingStaffRef' }
        receivedBy: { $ref: '#/components/schemas/NursingStaffRef' }
        status: { type: string, enum: [ WAITING, ACKNOWLEDGED ], description: 'WAITING reads "Waiting for acknowledgement"' }
        acknowledgedAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        updatedAt: { type: string, format: date-time }
        version: { type: integer }

    NursingPendingHandover:
      allOf:
        - $ref: '#/components/schemas/NursingHandover'
        - type: object
          required: [ patient ]
          properties:
            patient: { $ref: '#/components/schemas/PatientRef' }

    WardHandoverList:
      type: object
      required: [ wards, ward, shift, shiftLabel, shiftDate, patients ]
      properties:
        wards:
          type: array
          items:
            type: object
            required: [ id, name ]
            properties:
              id: { type: string, format: uuid }
              name: { type: string }
        ward:
          type: object
          nullable: true
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string }
        shift: { $ref: '#/components/schemas/NursingShift' }
        shiftLabel: { type: string }
        shiftDate: { type: string, format: date, description: Local date the running shift started on }
        patients:
          type: array
          items:
            type: object
            required: [ admissionId, patient, bedCode, roomName, admittedAt, lastHandover, handedOverThisShift ]
            properties:
              admissionId: { type: string, format: uuid }
              patient: { $ref: '#/components/schemas/PatientRef' }
              bedCode: { type: string }
              roomName: { type: string }
              admittedAt: { type: string, format: date-time }
              lastHandover:
                nullable: true
                allOf:
                  - $ref: '#/components/schemas/NursingHandover'
              handedOverThisShift: { type: boolean }

    IoKind:
      type: string
      enum: [ INTAKE, OUTPUT ]

    IoRoute:
      type: string
      description: 'INTAKE: ORAL, IV, TUBE. OUTPUT: URINE, DRAIN, VOMIT, STOOL.'
      enum: [ ORAL, IV, TUBE, URINE, DRAIN, VOMIT, STOOL ]

    IoEntryInput:
      type: object
      required: [ recordedAt, kind, route, volumeMl ]
      properties:
        recordedAt: { type: string, format: date-time }
        kind: { $ref: '#/components/schemas/IoKind' }
        route: { $ref: '#/components/schemas/IoRoute' }
        volumeMl: { type: integer, minimum: 1, maximum: 5000 }
        note: { type: string, maxLength: 300, nullable: true }

    IoEntry:
      type: object
      required: [ id, admissionId, recordedAt, kind, route, volumeMl, note, enteredInError, errorReason, errorAt, recordedBy, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        admissionId: { type: string, format: uuid }
        recordedAt: { type: string, format: date-time }
        kind: { $ref: '#/components/schemas/IoKind' }
        route: { $ref: '#/components/schemas/IoRoute' }
        volumeMl: { type: integer }
        note: { type: string, nullable: true }
        enteredInError: { type: boolean }
        errorReason: { type: string, nullable: true }
        errorAt: { type: string, format: date-time, nullable: true }
        recordedBy: { type: string, nullable: true, description: Name of who charted it }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    IoChart:
      type: object
      required: [ date, timezone, dayStart, dayEnd, admission, patient, entries, totals ]
      properties:
        date: { type: string, format: date }
        timezone: { type: string, example: Asia/Kolkata }
        dayStart: { type: string, format: date-time, description: Local midnight starting the day, as UTC }
        dayEnd: { type: string, format: date-time, description: Next local midnight, as UTC }
        admission:
          type: object
          required: [ id, admissionNumber, status, wardName, bedCode ]
          properties:
            id: { type: string, format: uuid }
            admissionNumber: { type: string }
            status: { type: string }
            wardName: { type: string }
            bedCode: { type: string }
        patient: { $ref: '#/components/schemas/PatientRef' }
        entries:
          type: array
          items: { $ref: '#/components/schemas/IoEntry' }
        totals:
          type: object
          required: [ intake, output, balanceMl ]
          properties:
            intake:
              type: object
              required: [ ORAL, IV, TUBE, total ]
              properties:
                ORAL: { type: integer }
                IV: { type: integer }
                TUBE: { type: integer }
                total: { type: integer }
            output:
              type: object
              required: [ URINE, DRAIN, VOMIT, STOOL, total ]
              properties:
                URINE: { type: integer }
                DRAIN: { type: integer }
                VOMIT: { type: integer }
                STOOL: { type: integer }
                total: { type: integer }
            balanceMl: { type: integer, description: Intake minus output, ml }
```

---

## 4. `frontend/shared/config/navigation.ts`

Import (in the lucide-react import list; `ClipboardPlus` exists in the installed lucide-react,
`dist/esm/icons/clipboard-plus.mjs`):

```ts
  ClipboardPlus,
```

Items (in the "Inpatient care" group, after the `/nursing/tasks` entry):

```ts
      { href: "/nursing/handover", label: "Shift handover", icon: ClipboardPlus, description: "SBAR handover per patient, by ward, and acknowledgement", permission: "nursing.read" },
      { href: "/nursing/intake-output", label: "Intake and output", icon: ClipboardPlus, description: "Fluid intake, output and 24-hour balance per patient", permission: "nursing.read" },
```

If one icon for both reads poorly, `Droplets` (also installed) suits intake and output.
