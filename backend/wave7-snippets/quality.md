# Quality and NABH module: entries for the shared files

The `quality` module (backend `src/modules/quality`, schema `quality.prisma`, migration
`20261206560000_quality`, frontend `features/quality` and `app/(dashboard)/quality`) is built, but
it does not edit the shared files. Paste the blocks below. Until you do, backend `tsc` fails only on
the missing permission strings and the `quality_incident` ID key; frontend `contract-check.ts`
fails until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:seed` (permissions and roles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the route imports:

```ts
import { qualityRoutes } from './modules/quality/quality.routes.ts';
```

With the event-registration imports:

```ts
import { registerQualityPatientsMerged } from './modules/quality/index.ts';
```

With the `v1.use(...)` lines:

```ts
  v1.use(qualityRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerQualityPatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'quality.read': { module: 'quality', description: 'View incidents (patient-linked reads are audited), quality indicators, checklists, audits and the quality dashboard' },
  'quality.manage': { module: 'quality', description: 'Review incidents (status, RCA, corrective actions), manage indicators and monthly values, checklists, and conduct audits' },
  'quality.incidents.report': { module: 'quality', description: 'Report an incident (medication error, fall, needle-stick, near miss ...), optionally anonymously' },
```

Default roles: add `'quality.incidents.report'` to **every** existing staff role: `doctor`, `nurse`,
`front_desk`, `billing`, `pharmacist`, `lab`, `blood_bank`, `store`, `management` (and any other
staff role added by other waves). Add `'quality.read'` to `management` too.

New role (after `management`):

```ts
  {
    key: 'quality_manager',
    name: 'Quality manager',
    description: 'Incident review with RCA and CAPA, quality indicators, audits and checklists (NABH).',
    permissions: ['settings.read', 'patients.read', 'quality.read', 'quality.manage', 'quality.incidents.report'],
  },
```

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  quality_incident: { label: 'Incident report', prefix: 'INC', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

Nothing new (the module only subscribes to `PatientsMerged`).

---

## 5. `frontend/shared/config/navigation.ts`

Import `ShieldCheck`, `TriangleAlert`, `TrendingUp` and `ListChecks` from `lucide-react`. New group
(before "Hospital setup"):

```ts
  {
    label: "Quality",
    items: [
      { href: "/quality", label: "Quality overview", icon: ShieldCheck, description: "Open incidents by severity, overdue actions, indicators off target", permission: "quality.read" },
      { href: "/quality/incidents/new", label: "Report incident", icon: TriangleAlert, description: "Report a fall, medication error, needle-stick or near miss", permission: "quality.incidents.report" },
      { href: "/quality/incidents", label: "Incidents", icon: TriangleAlert, description: "Review incidents: RCA and corrective actions", permission: "quality.read" },
      { href: "/quality/indicators", label: "Quality indicators", icon: TrendingUp, description: "NABH indicators: monthly values and trend", permission: "quality.read" },
      { href: "/quality/audits", label: "Audits", icon: ListChecks, description: "Checklists and audits with compliance", permission: "quality.read" },
    ],
  },
```

---

## 6. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Quality
```

Just before `components:` (end of `paths:`):

```yaml
  /quality/dashboard:
    get:
      tags: [ Quality ]
      summary: Open incidents by severity, overdue corrective actions, indicators off target
      description: 'Permission: quality.read. Off target is judged on the latest month of each active indicator.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityDashboard' }
  /quality/incidents:
    get:
      tags: [ Quality ]
      summary: Incidents, newest first
      description: 'Permission: quality.read. Search by incident number or location. Each listed incident with a patient is audited with its patientId.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/IncidentStatus' } }
        - { name: severity, in: query, schema: { $ref: '#/components/schemas/IncidentSeverity' } }
        - { name: type, in: query, schema: { $ref: '#/components/schemas/IncidentType' } }
        - { name: open, in: query, description: 'true for every status except CLOSED', schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ occurredAt, -occurredAt, severity, -severity, incidentNumber, -incidentNumber, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/Incident' } }
    post:
      tags: [ Quality ]
      summary: Report an incident
      description: |
        Permission: quality.incidents.report (every staff role).
        With anonymous=true no reporter is stored: not on the incident, not in created_by, not in the audit log.
        A named patient is audited with patientId. 422 INVALID_DATE (time in the future). 404 for an unknown patient.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/IncidentInput' }
      responses:
        '201':
          description: Reported
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/IncidentReceipt' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/incidents/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Quality ]
      summary: One incident with its corrective actions
      description: 'Permission: quality.read. Audited with the patientId when a patient is named.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Incident' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Quality ]
      summary: Move an incident on (REPORTED, UNDER_REVIEW, RCA, CLOSED) and save RCA notes
      description: |
        Permission: quality.manage. Status only moves forward. Closing needs RCA notes and every corrective action done.
        422 INCIDENT_CLOSED, INVALID_STATUS, RCA_REQUIRED, CAPA_OPEN. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version ]
              properties:
                version: { type: integer }
                status: { $ref: '#/components/schemas/IncidentStatus' }
                rcaNotes: { type: string, nullable: true, maxLength: 8000 }
                closureNote: { type: string, nullable: true, maxLength: 2000 }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Incident' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/incidents/{id}/capas:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Quality ]
      summary: Add a corrective or preventive action (CAPA)
      description: 'Permission: quality.manage. 422 INCIDENT_CLOSED.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ action, owner, dueOn ]
              properties:
                action: { type: string, minLength: 3, maxLength: 500 }
                owner: { type: string, minLength: 2, maxLength: 120 }
                dueOn: { type: string, format: date }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Incident' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/incidents/{id}/capas/{capaId}:
    parameters:
      - $ref: '#/components/parameters/id'
      - { name: capaId, in: path, required: true, schema: { type: string, format: uuid } }
    patch:
      tags: [ Quality ]
      summary: Mark a corrective action done, or not done
      description: 'Permission: quality.manage. 422 INCIDENT_CLOSED. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, done ]
              properties:
                version: { type: integer }
                done: { type: boolean }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Incident' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/indicators:
    get:
      tags: [ Quality ]
      summary: Quality indicators with their latest month
      description: 'Permission: quality.read. Search by name or code.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: isActive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ name, -name, code, -code ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/QualityIndicator' } }
    post:
      tags: [ Quality ]
      summary: Add a quality indicator
      description: 'Permission: quality.manage. 422 DUPLICATE_CODE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/QualityIndicatorInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityIndicator' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/indicators/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Quality ]
      summary: One quality indicator
      description: 'Permission: quality.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityIndicator' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Quality ]
      summary: Edit a quality indicator
      description: 'Permission: quality.manage. 422 DUPLICATE_CODE. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/QualityIndicatorInput'
                - type: object
                  required: [ version ]
                  properties:
                    version: { type: integer }
                    isActive: { type: boolean }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityIndicator' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/indicators/{id}/values:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Quality ]
      summary: Monthly values of an indicator, oldest first (the trend)
      description: 'Permission: quality.read. from and to are months, YYYY-MM.'
      parameters:
        - { name: from, in: query, schema: { type: string, pattern: '^\d{4}-\d{2}$' } }
        - { name: to, in: query, schema: { type: string, pattern: '^\d{4}-\d{2}$' } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityIndicatorTrend' }
        '404': { $ref: '#/components/responses/Error' }
    post:
      tags: [ Quality ]
      summary: Enter or correct the value of a month
      description: |
        Permission: quality.manage. Rate = numerator / denominator x multiplier (null when the denominator is 0).
        To correct a month already entered, send its version. 422 VALUE_EXISTS, INVALID_MONTH (future). 409 when the version is stale.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ month, numerator, denominator ]
              properties:
                month: { type: string, pattern: '^\d{4}-\d{2}$' }
                numerator: { type: integer, minimum: 0 }
                denominator: { type: integer, minimum: 0 }
                note: { type: string, nullable: true, maxLength: 500 }
                version: { type: integer }
      responses:
        '201':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityIndicatorValue' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/checklists:
    get:
      tags: [ Quality ]
      summary: Audit checklist templates
      description: 'Permission: quality.read.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: isActive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ name, -name ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/QualityChecklist' } }
    post:
      tags: [ Quality ]
      summary: Add a checklist template with its items
      description: 'Permission: quality.manage. 422 DUPLICATE_NAME.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/QualityChecklistInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityChecklist' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/checklists/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Quality ]
      summary: One checklist with its items
      description: 'Permission: quality.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityChecklist' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Quality ]
      summary: Edit a checklist (past audits keep their own copy of the items)
      description: 'Permission: quality.manage. 422 DUPLICATE_NAME. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/QualityChecklistInput'
                - type: object
                  required: [ version ]
                  properties:
                    version: { type: integer }
                    isActive: { type: boolean }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityChecklist' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/audits:
    get:
      tags: [ Quality ]
      summary: Conducted audits, newest first
      description: 'Permission: quality.read. Search by checklist name; from and to are dates.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: checklistId, in: query, schema: { type: string, format: uuid } }
        - { name: departmentId, in: query, schema: { type: string, format: uuid } }
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ auditDate, -auditDate, compliancePct, -compliancePct ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/QualityAudit' } }
    post:
      tags: [ Quality ]
      summary: Record an audit with a checklist for a department and date
      description: |
        Permission: quality.manage. One answer (YES, NO, NOT_APPLICABLE) for every item of the checklist.
        Compliance = YES / (YES + NO) x 100; null when every item is not applicable.
        422 INVALID_DATE (future), CHECKLIST_INACTIVE, INVALID_RESPONSES. 404 unknown department or checklist.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ checklistId, departmentId, auditDate, responses ]
              properties:
                checklistId: { type: string, format: uuid }
                departmentId: { type: string, format: uuid }
                auditDate: { type: string, format: date }
                responses:
                  type: array
                  minItems: 1
                  items:
                    type: object
                    required: [ itemId, result ]
                    properties:
                      itemId: { type: string, format: uuid }
                      result: { $ref: '#/components/schemas/AuditResult' }
                      note: { type: string, nullable: true, maxLength: 300 }
                note: { type: string, nullable: true, maxLength: 1000 }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityAudit' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /quality/audits/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Quality ]
      summary: One audit with every answer
      description: 'Permission: quality.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/QualityAudit' }
        '404': { $ref: '#/components/responses/Error' }
```

At the end of the file (end of `components: schemas:`):

```yaml
    IncidentType:
      type: string
      enum: [ MEDICATION_ERROR, FALL, NEEDLE_STICK, NEAR_MISS, ADVERSE_DRUG_REACTION, EQUIPMENT, OTHER ]

    IncidentSeverity:
      type: string
      enum: [ NO_HARM, MILD, MODERATE, SEVERE, DEATH ]

    IncidentStatus:
      type: string
      enum: [ REPORTED, UNDER_REVIEW, RCA, CLOSED ]

    AuditResult:
      type: string
      enum: [ 'YES', 'NO', NOT_APPLICABLE ]

    TargetStatus:
      type: string
      enum: [ MET, NOT_MET, NO_DATA ]

    IncidentInput:
      type: object
      required: [ type, severity, occurredAt, location, description ]
      properties:
        type: { $ref: '#/components/schemas/IncidentType' }
        severity: { $ref: '#/components/schemas/IncidentSeverity' }
        occurredAt: { type: string, format: date-time }
        location: { type: string, minLength: 2, maxLength: 120 }
        patientId: { type: string, format: uuid, nullable: true }
        description: { type: string, minLength: 10, maxLength: 4000 }
        anonymous: { type: boolean, default: false }

    IncidentReceipt:
      type: object
      required: [ id, incidentNumber, status, anonymous ]
      properties:
        id: { type: string, format: uuid }
        incidentNumber: { type: string }
        status: { $ref: '#/components/schemas/IncidentStatus' }
        anonymous: { type: boolean }

    IncidentCapa:
      type: object
      required: [ id, action, owner, dueOn, done, doneAt, doneByName, overdue, version ]
      properties:
        id: { type: string, format: uuid }
        action: { type: string }
        owner: { type: string }
        dueOn: { type: string, format: date }
        done: { type: boolean }
        doneAt: { type: string, format: date-time, nullable: true }
        doneByName: { type: string, nullable: true }
        overdue: { type: boolean }
        version: { type: integer }

    Incident:
      type: object
      required: [ id, incidentNumber, type, severity, occurredAt, location, patient, description, anonymous, reportedByName, status, rcaNotes, closedAt, closureNote, capas, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        incidentNumber: { type: string }
        type: { $ref: '#/components/schemas/IncidentType' }
        severity: { $ref: '#/components/schemas/IncidentSeverity' }
        occurredAt: { type: string, format: date-time }
        location: { type: string }
        patient:
          type: object
          nullable: true
          required: [ id, mrn, fullName ]
          properties:
            id: { type: string, format: uuid }
            mrn: { type: string }
            fullName: { type: string }
        description: { type: string }
        anonymous: { type: boolean }
        reportedByName: { type: string, nullable: true, description: Null for an anonymous report }
        status: { $ref: '#/components/schemas/IncidentStatus' }
        rcaNotes: { type: string, nullable: true }
        closedAt: { type: string, format: date-time, nullable: true }
        closureNote: { type: string, nullable: true }
        capas: { type: array, items: { $ref: '#/components/schemas/IncidentCapa' } }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    QualityIndicatorInput:
      type: object
      required: [ code, name, numeratorDefinition, denominatorDefinition, unit, target ]
      properties:
        code: { type: string, maxLength: 20 }
        name: { type: string, minLength: 3, maxLength: 160 }
        numeratorDefinition: { type: string, maxLength: 500 }
        denominatorDefinition: { type: string, maxLength: 500 }
        multiplier: { type: integer, minimum: 1, default: 100, description: '100 for a percentage, 1000 for per 1000 ...' }
        unit: { type: string, maxLength: 40 }
        target: { type: number, minimum: 0 }
        direction: { type: string, enum: [ HIGHER_BETTER, LOWER_BETTER ], default: HIGHER_BETTER }

    QualityIndicatorValue:
      type: object
      required: [ id, month, numerator, denominator, rate, status, note, version ]
      properties:
        id: { type: string, format: uuid }
        month: { type: string, example: '2026-11' }
        numerator: { type: integer }
        denominator: { type: integer }
        rate: { type: number, nullable: true }
        status: { $ref: '#/components/schemas/TargetStatus' }
        note: { type: string, nullable: true }
        version: { type: integer }

    QualityIndicator:
      type: object
      required: [ id, code, name, numeratorDefinition, denominatorDefinition, multiplier, unit, target, direction, frequency, isActive, latest, version ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        numeratorDefinition: { type: string }
        denominatorDefinition: { type: string }
        multiplier: { type: integer }
        unit: { type: string }
        target: { type: number }
        direction: { type: string, enum: [ HIGHER_BETTER, LOWER_BETTER ] }
        frequency: { type: string, enum: [ MONTHLY ] }
        isActive: { type: boolean }
        latest:
          nullable: true
          allOf:
            - $ref: '#/components/schemas/QualityIndicatorValue'
        version: { type: integer }

    QualityIndicatorTrend:
      type: object
      required: [ indicator, values ]
      properties:
        indicator: { $ref: '#/components/schemas/QualityIndicator' }
        values: { type: array, items: { $ref: '#/components/schemas/QualityIndicatorValue' } }

    QualityChecklistInput:
      type: object
      required: [ name, items ]
      properties:
        name: { type: string, minLength: 3, maxLength: 120 }
        description: { type: string, nullable: true, maxLength: 500 }
        items: { type: array, minItems: 1, maxItems: 100, items: { type: string, minLength: 3, maxLength: 300 } }

    QualityChecklist:
      type: object
      required: [ id, name, description, isActive, items, version ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        description: { type: string, nullable: true }
        isActive: { type: boolean }
        items:
          type: array
          items:
            type: object
            required: [ id, position, text ]
            properties:
              id: { type: string, format: uuid }
              position: { type: integer }
              text: { type: string }
        version: { type: integer }

    QualityAudit:
      type: object
      required: [ id, checklistId, checklistName, department, auditDate, auditedByName, compliantCount, applicableCount, compliancePct, note, responses, createdAt ]
      properties:
        id: { type: string, format: uuid }
        checklistId: { type: string, format: uuid }
        checklistName: { type: string }
        department:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        auditDate: { type: string, format: date }
        auditedByName: { type: string, nullable: true }
        compliantCount: { type: integer }
        applicableCount: { type: integer }
        compliancePct: { type: number, nullable: true }
        note: { type: string, nullable: true }
        responses:
          type: array
          items:
            type: object
            required: [ position, itemText, result, note ]
            properties:
              position: { type: integer }
              itemText: { type: string }
              result: { $ref: '#/components/schemas/AuditResult' }
              note: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }

    QualityDashboard:
      type: object
      required: [ openIncidents, openIncidentsTotal, overdueCapas, indicatorsOffTarget ]
      properties:
        openIncidents:
          type: array
          items:
            type: object
            required: [ severity, count ]
            properties:
              severity: { $ref: '#/components/schemas/IncidentSeverity' }
              count: { type: integer }
        openIncidentsTotal: { type: integer }
        overdueCapas:
          type: array
          items:
            type: object
            required: [ id, incidentId, incidentNumber, action, owner, dueOn ]
            properties:
              id: { type: string, format: uuid }
              incidentId: { type: string, format: uuid }
              incidentNumber: { type: string }
              action: { type: string }
              owner: { type: string }
              dueOn: { type: string, format: date }
        indicatorsOffTarget: { type: array, items: { $ref: '#/components/schemas/QualityIndicator' } }
```

---

## 7. Other modules

Nothing needed. Uses only exported `patientsService.brief/briefs`, `usersService.names`,
`settingsService.nextId/getHospitalSummary/getDepartment/departmentNames`, and on the frontend
`PatientPicker` (patients) and `useActiveDepartments` (settings), both already exported.

---

## 8. Docs (`docs/features.md`)

Module map row:

```md
| Quality and NABH | `quality` | incidents, CAPA, quality indicators and monthly values, checklists, audits | + |
```

New section (after 14a Front desk):

```md
## 14b. Quality and NABH (`quality`)

| Feature | Priority | Main users |
|---|---|---|
| Incident reporting by any staff member, optionally anonymous (no reporter stored); review REPORTED, UNDER_REVIEW, RCA, CLOSED with RCA notes and corrective actions (CAPA) | v1 (built, `quality` module: never deleted; closing needs RCA and every CAPA done) | All staff, quality manager |
| Quality indicators (NABH style): numerator/denominator, target, monthly values, rate and met / not met, trend | v1 (built) | Quality manager |
| Audit checklists (e.g. hand hygiene) and audits per department and date with compliance % | v1 (built) | Quality manager |
| Quality dashboard: open incidents by severity, overdue CAPAs, indicators off target | v1 (built) | Quality manager, management |
```

No decision record needed. No env switch.

---

## Left for polish

- Indicator values are entered by hand; no automatic computation from other modules' data.
- Frequencies other than monthly. Indicator edit form and checklist edit/deactivate form on the
  frontend (the PATCH APIs exist).
- Incident attachments; notification to the quality manager on a severe incident or death.
- More incident list filters (type, date range), CSV export, printable incident form.
- Frontend screen tests (only schema tests written; no screen changes money or stock).

---

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` pass. `npx tsc --noEmit`: the only errors
  in `modules/quality` are the missing `quality.*` permission strings and the `quality_incident` ID key
  (sections 2 and 3). `npx vitest run src/modules/quality`: 16 passed.
- Frontend: `npx tsc --noEmit`: the only quality errors are in `features/quality/contract-check.ts`
  (schemas not yet in openapi.yaml / gen:api). `npx eslint features/quality "app/(dashboard)/quality"`
  clean. `npx vitest run features/quality`: 5 passed.
- The two `[id]` pages type `params` as `Promise<{ id: string }>` rather than `PageProps<...>`, because
  the route types for new routes only appear after `next dev`/`next build`. Switch to `PageProps` if preferred.
