# Assets module: entries for the shared files

The `assets` module (backend `src/modules/assets`, schema `assets.prisma`, migration
`20261206510000_assets`, frontend `features/assets` and `app/(dashboard)/assets`) is built, but it
does not edit the shared files. Paste the blocks below. Until you do, backend `tsc` fails only on the
missing `assets.*` permission strings and the `asset_tag` ID key; frontend `contract-check.ts` fails
until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:deploy`, `npm run db:seed` (permissions and role bundles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { assetsRoutes } from './modules/assets/assets.routes.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(assetsRoutes);
```

No events.

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'assets.read': { module: 'assets', description: 'View the equipment and asset register, maintenance schedules, breakdowns, calibrations and depreciation' },
  'assets.manage': { module: 'assets', description: 'Register, edit and condemn assets; PM schedules and visits; assign and resolve breakdowns; record calibrations' },
  'assets.report': { module: 'assets', description: 'Report a breakdown of an asset (and find the asset to report)' },
```

Default role bundles (`DEFAULT_ROLES`). Add to the existing roles:

- `doctor`, `nurse`, `lab`, `blood_bank`, `pharmacist`: `'assets.report'`
- `management`: `'assets.read'`, `'assets.report'`

And a new role (after `store`):

```ts
  {
    key: 'biomedical',
    name: 'Biomedical engineering',
    description: 'Equipment register, preventive maintenance, breakdowns and calibration.',
    permissions: ['settings.read', 'assets.read', 'assets.manage', 'assets.report'],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  asset_tag: { label: 'Asset tag', prefix: 'AST', resetRule: 'NEVER', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

Nothing.

---

## 5. `frontend/shared/config/navigation.ts`

Import `CalendarCheck` and `TriangleAlert` from `lucide-react` (`Wrench` is already imported). New group after "Store":

```ts
  {
    label: "Equipment",
    items: [
      { href: "/assets", label: "Asset register", icon: Wrench, description: "Equipment and assets, warranty, AMC and book value", permission: "assets.read" },
      { href: "/assets/maintenance", label: "Maintenance due", icon: CalendarCheck, description: "Preventive maintenance due and overdue", permission: "assets.read" },
      { href: "/assets/breakdowns", label: "Breakdowns", icon: TriangleAlert, description: "Report a faulty asset and follow the repair", permission: "assets.report" },
    ],
  },
```

---

## 6. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Assets
```

Just before `components:`:

```yaml
  /assets:
    get:
      tags: [ Assets ]
      summary: The asset register
      description: 'Permission: assets.read or assets.report. Search by asset tag, name, serial number or model.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/AssetStatus' } }
        - { name: category, in: query, schema: { $ref: '#/components/schemas/AssetCategory' } }
        - { name: departmentId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ assetTag, -assetTag, name, -name, purchaseDate, -purchaseDate, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/Asset' } }
    post:
      tags: [ Assets ]
      summary: Register an asset (tag from the asset_tag sequence)
      description: |
        Permission: assets.manage.
        422 INVALID_DATE (purchase in the future, warranty ending before purchase), DEPARTMENT_NOT_FOUND.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AssetInput' }
      responses:
        '201':
          description: Registered
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Asset' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/maintenance-due:
    get:
      tags: [ Assets ]
      summary: Preventive maintenance due and overdue, most overdue first
      description: 'Permission: assets.read. Active schedules of assets not condemned, due on or before today plus withinDays.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: withinDays, in: query, schema: { type: integer, minimum: 0, maximum: 365, default: 7 } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/AssetPmSchedule' } }
  /assets/breakdowns:
    get:
      tags: [ Assets ]
      summary: Breakdown tickets, newest first
      description: 'Permission: assets.read or assets.report. Search by description, asset tag or name. unresolved=true lists open and assigned tickets.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ OPEN, ASSIGNED, RESOLVED ] } }
        - { name: assetId, in: query, schema: { type: string, format: uuid } }
        - { name: unresolved, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ reportedAt, -reportedAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/AssetBreakdown' } }
    post:
      tags: [ Assets ]
      summary: Report a breakdown (a working asset is marked out of order)
      description: 'Permission: assets.report. 422 ASSET_CONDEMNED.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ assetId, description ]
              properties:
                assetId: { type: string, format: uuid }
                description: { type: string, minLength: 3, maxLength: 500 }
      responses:
        '201':
          description: Reported
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetBreakdown' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/breakdowns/{id}/assign:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Assets ]
      summary: Assign a breakdown to an engineer or vendor (asset goes under maintenance)
      description: 'Permission: assets.manage. 422 ALREADY_RESOLVED. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, assignedTo ]
              properties:
                version: { type: integer }
                assignedTo: { type: string, minLength: 2, maxLength: 160 }
      responses:
        '200':
          description: Assigned
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetBreakdown' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/breakdowns/{id}/resolve:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Assets ]
      summary: Resolve a breakdown; downtime is the minutes since it was reported
      description: 'Permission: assets.manage. The asset goes back in use when no other ticket on it is open. 422 ALREADY_RESOLVED. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, resolution ]
              properties:
                version: { type: integer }
                resolution: { type: string, minLength: 3, maxLength: 500 }
                vendor: { type: string, nullable: true, maxLength: 160 }
                costPaise: { type: integer, minimum: 0, default: 0 }
      responses:
        '200':
          description: Resolved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetBreakdown' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/pm-schedules/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Assets ]
      summary: Edit or switch off a maintenance schedule
      description: 'Permission: assets.manage. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/AssetPmScheduleInput'
                - type: object
                  required: [ version, isActive ]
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
                  data: { $ref: '#/components/schemas/AssetPmSchedule' }
        '409': { $ref: '#/components/responses/Error' }
  /assets/pm-schedules/{id}/visits:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Assets ]
      summary: Record a PM visit; the next due date moves one frequency after it
      description: 'Permission: assets.manage. 422 INVALID_DATE (in the future), SCHEDULE_INACTIVE, ASSET_CONDEMNED. 409 when the schedule version is stale.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, doneOn ]
              properties:
                version: { type: integer, description: The schedule's version }
                doneOn: { type: string, format: date }
                results:
                  type: array
                  maxItems: 50
                  items:
                    type: object
                    required: [ item, ok ]
                    properties:
                      item: { type: string }
                      ok: { type: boolean }
                vendor: { type: string, nullable: true, maxLength: 160 }
                costPaise: { type: integer, minimum: 0, default: 0 }
                notes: { type: string, nullable: true, maxLength: 500 }
      responses:
        '201':
          description: Recorded; the updated schedule
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetPmSchedule' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Assets ]
      summary: One asset with its schedules, PM visits, breakdowns, calibrations and depreciation
      description: 'Permission: assets.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetDetail' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Assets ]
      summary: Edit an asset (not a condemned one)
      description: 'Permission: assets.manage. 422 ASSET_CONDEMNED, INVALID_DATE, DEPARTMENT_NOT_FOUND. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/AssetInput'
                - type: object
                  required: [ version, status ]
                  properties:
                    version: { type: integer }
                    status: { type: string, enum: [ IN_USE, UNDER_MAINTENANCE, OUT_OF_ORDER ] }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Asset' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/{id}/condemn:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Assets ]
      summary: Condemn an asset; it stays on the register with the reason
      description: 'Permission: assets.manage. 422 ASSET_CONDEMNED (already). 409 when the version is stale.'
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
          description: Condemned
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Asset' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/{id}/pm-schedules:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Assets ]
      summary: Add a preventive maintenance schedule to an asset
      description: 'Permission: assets.manage. 422 ASSET_CONDEMNED.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AssetPmScheduleInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetPmSchedule' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/{id}/calibrations:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Assets ]
      summary: Record a calibration of medical equipment, with its certificate
      description: |
        Permission: assets.manage. multipart/form-data; the certificate file (PDF, JPEG or PNG, type
        checked by content) is optional. 422 NOT_MEDICAL_EQUIPMENT, INVALID_DATE (calibrated in the
        future, or due not after it), UNSUPPORTED_FILE_TYPE, ASSET_CONDEMNED. 413 when the file is too large.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          multipart/form-data:
            schema:
              type: object
              required: [ calibratedOn, dueOn, result ]
              properties:
                calibratedOn: { type: string, format: date }
                dueOn: { type: string, format: date }
                agency: { type: string, maxLength: 160 }
                certificateNumber: { type: string, maxLength: 80 }
                result: { type: string, enum: [ PASS, FAIL ] }
                notes: { type: string, maxLength: 500 }
                file: { type: string, format: binary }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AssetCalibration' }
        '413': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /assets/{id}/calibrations/{calibrationId}/certificate:
    parameters:
      - $ref: '#/components/parameters/id'
      - { name: calibrationId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ Assets ]
      summary: Open a calibration certificate
      description: 'Permission: assets.read. Sent with Cache-Control: private, no-store. 404 when there is no certificate.'
      responses:
        '200':
          description: The file
          content:
            application/pdf: {}
            image/jpeg: {}
            image/png: {}
        '404': { $ref: '#/components/responses/Error' }
```

At the end of the file (under `components: schemas:`, indented 4 spaces):

```yaml
    AssetCategory:
      type: string
      enum: [ MEDICAL_EQUIPMENT, IT, FURNITURE, VEHICLE, ELECTRICAL, OTHER ]

    AssetStatus:
      type: string
      enum: [ IN_USE, UNDER_MAINTENANCE, OUT_OF_ORDER, CONDEMNED ]

    AssetInput:
      type: object
      required: [ name, category ]
      properties:
        name: { type: string, minLength: 2, maxLength: 160 }
        category: { $ref: '#/components/schemas/AssetCategory' }
        make: { type: string, nullable: true, maxLength: 120 }
        model: { type: string, nullable: true, maxLength: 120 }
        serialNumber: { type: string, nullable: true, maxLength: 120 }
        departmentId: { type: string, format: uuid, nullable: true }
        location: { type: string, nullable: true, maxLength: 160 }
        supplier: { type: string, nullable: true, maxLength: 160 }
        purchaseDate: { type: string, format: date, nullable: true }
        costPaise: { type: integer, minimum: 0, default: 0 }
        salvagePaise: { type: integer, minimum: 0, default: 0, description: Not more than costPaise }
        usefulLifeYears: { type: integer, minimum: 1, maximum: 50, nullable: true }
        warrantyEndsOn: { type: string, format: date, nullable: true }
        amcEndsOn: { type: string, format: date, nullable: true }

    AssetDepreciation:
      type: object
      description: Straight line from the purchase date over the useful life, down to the salvage value. Computed on each read.
      required: [ annualPaise, accumulatedPaise, bookValuePaise, lifeUsed, fullyDepreciatedOn ]
      properties:
        annualPaise: { type: integer }
        accumulatedPaise: { type: integer }
        bookValuePaise: { type: integer }
        lifeUsed: { type: number, description: 0 to 1 }
        fullyDepreciatedOn: { type: string, format: date }

    Asset:
      type: object
      required: [ id, assetTag, name, category, make, model, serialNumber, department, location, supplier, purchaseDate, costPaise, salvagePaise, usefulLifeYears, warrantyEndsOn, amcEndsOn, underWarranty, underAmc, status, condemnedAt, condemnReason, depreciation, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        assetTag: { type: string, example: AST-000123 }
        name: { type: string }
        category: { $ref: '#/components/schemas/AssetCategory' }
        make: { type: string, nullable: true }
        model: { type: string, nullable: true }
        serialNumber: { type: string, nullable: true }
        department:
          type: object
          nullable: true
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        location: { type: string, nullable: true }
        supplier: { type: string, nullable: true }
        purchaseDate: { type: string, format: date, nullable: true }
        costPaise: { type: integer }
        salvagePaise: { type: integer }
        usefulLifeYears: { type: integer, nullable: true }
        warrantyEndsOn: { type: string, format: date, nullable: true }
        amcEndsOn: { type: string, format: date, nullable: true }
        underWarranty: { type: boolean }
        underAmc: { type: boolean }
        status: { $ref: '#/components/schemas/AssetStatus' }
        condemnedAt: { type: string, format: date-time, nullable: true }
        condemnReason: { type: string, nullable: true }
        depreciation:
          nullable: true
          allOf:
            - $ref: '#/components/schemas/AssetDepreciation'
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    AssetRef:
      type: object
      required: [ id, assetTag, name, status ]
      properties:
        id: { type: string, format: uuid }
        assetTag: { type: string }
        name: { type: string }
        status: { $ref: '#/components/schemas/AssetStatus' }

    AssetPmScheduleInput:
      type: object
      required: [ title, frequencyDays, nextDueOn ]
      properties:
        title: { type: string, minLength: 2, maxLength: 160 }
        frequencyDays: { type: integer, minimum: 1, maximum: 3650 }
        nextDueOn: { type: string, format: date }
        checklist: { type: array, maxItems: 50, items: { type: string, maxLength: 200 } }

    AssetPmSchedule:
      type: object
      required: [ id, asset, title, frequencyDays, nextDueOn, lastDoneOn, checklist, isActive, overdue, daysUntilDue, version ]
      properties:
        id: { type: string, format: uuid }
        asset: { $ref: '#/components/schemas/AssetRef' }
        title: { type: string }
        frequencyDays: { type: integer }
        nextDueOn: { type: string, format: date }
        lastDoneOn: { type: string, format: date, nullable: true }
        checklist: { type: array, items: { type: string } }
        isActive: { type: boolean }
        overdue: { type: boolean }
        daysUntilDue: { type: integer, description: Negative when overdue }
        version: { type: integer }

    AssetPmVisit:
      type: object
      required: [ id, scheduleId, doneOn, results, vendor, costPaise, notes, recordedBy, createdAt ]
      properties:
        id: { type: string, format: uuid }
        scheduleId: { type: string, format: uuid }
        doneOn: { type: string, format: date }
        results:
          type: array
          items:
            type: object
            required: [ item, ok ]
            properties:
              item: { type: string }
              ok: { type: boolean }
        vendor: { type: string, nullable: true }
        costPaise: { type: integer }
        notes: { type: string, nullable: true }
        recordedBy:
          type: object
          nullable: true
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }

    AssetBreakdown:
      type: object
      required: [ id, asset, description, status, reportedAt, reportedBy, assignedTo, assignedAt, resolvedAt, resolvedBy, resolution, vendor, costPaise, downtimeMinutes, version ]
      properties:
        id: { type: string, format: uuid }
        asset: { $ref: '#/components/schemas/AssetRef' }
        description: { type: string }
        status: { type: string, enum: [ OPEN, ASSIGNED, RESOLVED ] }
        reportedAt: { type: string, format: date-time }
        reportedBy:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        assignedTo: { type: string, nullable: true }
        assignedAt: { type: string, format: date-time, nullable: true }
        resolvedAt: { type: string, format: date-time, nullable: true }
        resolvedBy:
          type: object
          nullable: true
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        resolution: { type: string, nullable: true }
        vendor: { type: string, nullable: true }
        costPaise: { type: integer }
        downtimeMinutes: { type: integer, nullable: true }
        version: { type: integer }

    AssetCalibration:
      type: object
      required: [ id, calibratedOn, dueOn, overdue, agency, certificateNumber, result, notes, certificate, createdAt ]
      properties:
        id: { type: string, format: uuid }
        calibratedOn: { type: string, format: date }
        dueOn: { type: string, format: date }
        overdue: { type: boolean }
        agency: { type: string, nullable: true }
        certificateNumber: { type: string, nullable: true }
        result: { type: string, enum: [ PASS, FAIL ] }
        notes: { type: string, nullable: true }
        certificate:
          type: object
          nullable: true
          required: [ fileName, mimeType, sizeBytes ]
          properties:
            fileName: { type: string }
            mimeType: { type: string }
            sizeBytes: { type: integer }
        createdAt: { type: string, format: date-time }

    AssetDetail:
      allOf:
        - $ref: '#/components/schemas/Asset'
        - type: object
          required: [ schedules, visits, breakdowns, calibrations ]
          properties:
            schedules: { type: array, items: { $ref: '#/components/schemas/AssetPmSchedule' } }
            visits: { type: array, items: { $ref: '#/components/schemas/AssetPmVisit' } }
            breakdowns: { type: array, items: { $ref: '#/components/schemas/AssetBreakdown' } }
            calibrations: { type: array, items: { $ref: '#/components/schemas/AssetCalibration' } }
```

---

## 7. Other modules

Nothing new: uses `settingsService.getDepartment/departmentNames/getHospitalSummary/nextId` and
`usersService.names` (backend), `useActiveDepartments` from `features/settings` (frontend), all
already exported.

---

## 8. Docs

`docs/features.md`, section 11, change the row:

```
| Equipment / asset register and maintenance schedule | v1 (built, `assets` module: AST tags, warranty/AMC, condemn with reason, PM schedules with checklist and due list, breakdown tickets with downtime, calibration with certificate, straight-line depreciation) | Biomedical; all clinical staff report faults |
```

No env switch. No decision record.

---

## Left for polish

- Edit or switch off a PM schedule from the UI (API `PATCH /assets/pm-schedules/{id}` exists; the UI adds schedules and records visits only).
- Edit an asset from the UI (API `PATCH /assets/{id}` exists; the UI registers and condemns).
- A calibration-due list across assets (per asset now, with an "Overdue" flag).
- Screen tests beyond the money dialogs (register asset, resolve breakdown); a printable asset label.
- Supplier as a link to inventory suppliers, and "assigned to" picked from staff (both free text in v1).

---

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` passed. `npx vitest run src/modules/assets`: 13 tests passed.
  `npx tsc --noEmit`: the only errors in `modules/assets` are the `assets.*` permission strings
  (routes) and the `asset_tag` ID key (service), which sections 2 and 3 supply.
- Frontend: `npx tsc --noEmit`: only `features/assets/contract-check.ts` fails (Asset schemas not yet in
  `openapi.d.ts`; paste section 6 and run `npm run gen:api`). `npx eslint features/assets "app/(dashboard)/assets"`: clean.
  `npx vitest run features/assets`: 8 tests passed (schemas, resolve-breakdown and PM-visit dialogs).
- `app/(dashboard)/assets/[id]/page.tsx` types `params` as `Promise<{ id: string }>` instead of
  `PageProps<"/assets/[id]">`, because the generated route types do not list the new route until `next dev`/`build` runs.
