# Lab extras (wave 3): paste-ready entries for the shared files

The lab session does not edit the shared files. Paste these in, then run `npm run db:seed` (backend)
and `npm run gen:api` (frontend). Until then, expected errors:

- backend `npm run typecheck`: `lab.routes.ts` lines 14, 16, 27, 28 ("lab.packages.manage" / "lab.outsource.manage" not assignable to Permission).
- frontend `npx tsc --noEmit`: `features/lab/contract-check.ts` (new fields and schemas not yet in `shared/api/openapi.d.ts`).
- `backend/src/routes.test.ts` would flag the 6 new routes as undocumented until the openapi paths below are in.

No new ID sequence (no `id-formats.ts` change), no new domain event (no `events.ts` change), and no `app.ts` change: the new routes are in the existing `lab.routes.ts`.

---

## 1. `backend/src/modules/auth/permissions.ts`

Add after `'lab.results.verify'`:

```ts
  'lab.packages.manage': { module: 'lab', description: 'Create and edit lab test packages / panels and the tests in them' },
  'lab.outsource.manage': { module: 'lab', description: 'Send lab tests to an outside lab and record when the report comes back' },
```

Role bundles. Add both permissions to the bundle that already has `lab.tests.manage` and
`lab.results.verify` (the lab bundle, around line 257: `lab.read, lab.tests.manage, lab.orders.create,
lab.samples.collect, lab.results.enter, lab.results.verify`). Also add them to the admin bundle if it
lists permissions one by one instead of taking all of them:

```ts
      'lab.packages.manage',
      'lab.outsource.manage',
```

---

## 2. `frontend/shared/config/navigation.ts`

Add after the "Test master" entry (line ~112), in the same group. `Boxes` comes from `lucide-react`;
add it to the import.

```ts
      { href: "/lab/packages", label: "Lab packages", icon: Boxes, description: "Panels such as a full body checkup, billed at one price", permission: "lab.read" },
```

---

## 3. `backend/openapi.yaml`

### 3a. Changed path: `GET /lab/orders` (new query parameter)

Add to its `parameters:` list, after the `to` parameter:

```yaml
        - name: outsource
          in: query
          description: 'OUTSOURCED: orders with a test at an outside lab and not yet received. OVERDUE: of those, a test past its expected date.'
          schema: { type: string, enum: [ OUTSOURCED, OVERDUE ] }
```

### 3b. Changed path: `POST /lab/orders` (description only)

Replace its `description:` with:

```yaml
      description: 'Permission: lab.orders.create. Give testIds, packageIds or both. A package is billed as one line at its package price (its service); its tests become order items marked with the package. A test also in an ordered package is done and billed once, with the package. Walk-in orders open a draft bill. 422 PACKAGE_INACTIVE, TEST_INACTIVE.'
```

### 3c. Changed path: `POST /lab/orders/{id}/results` (description only)

Replace its `description:` with:

```yaml
      description: 'Permission: lab.results.enter. Calculates flags and copies ranges. 422 OUTSOURCE_PENDING while a test is at an outside lab and its report is not recorded as received.'
```

### 3d. New paths

Add after `/lab/orders/{id}/correct` (before `/pharmacy/overview`):

```yaml
  /lab/orders/{id}/outsource:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Lab ]
      summary: Send collected tests to an outside lab
      description: 'Permission: lab.outsource.manage. Only collected tests without a result, not already sent (422 INVALID_OUTSOURCE, ALREADY_OUTSOURCED). sentAt defaults to now and cannot be in the future; expectedAt must be after sentAt (422 INVALID_DATE). Results for these tests are refused until the report is received. Audited.'
      parameters:
        - $ref: "#/components/parameters/idempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/OutsourceLabItemsInput'
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: Marked as sent
          content:
            application/json:
              schema:
                type: object
                properties:
                  data: { $ref: '#/components/schemas/LabOrderDetail' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /lab/orders/{id}/outsource/receive:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Lab ]
      summary: Record that an outside lab report was received
      description: 'Permission: lab.outsource.manage. Only tests that were sent and not yet received (422 NOT_OUTSOURCED). receivedAt defaults to now, not in the future and not before sentAt (422 INVALID_DATE). Results are then entered as usual. Audited.'
      parameters:
        - $ref: "#/components/parameters/idempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - type: object
                  required: [ orderItemIds ]
                  properties:
                    orderItemIds: { type: array, minItems: 1, items: { type: string, format: uuid } }
                    receivedAt: { type: string, format: date-time }
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                properties:
                  data: { $ref: '#/components/schemas/LabOrderDetail' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /lab/packages:
    get:
      tags: [ Lab ]
      summary: List lab test packages / panels
      description: 'Permission: lab.read. Search matches the package service name or code.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: isActive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/LabPackage' } }
    post:
      tags: [ Lab ]
      summary: Define a lab package priced by one service
      description: 'Permission: lab.packages.manage. serviceId is an active LAB_TEST service that holds the package code, name and one price (422 INVALID_SERVICE); it may not be a single test''s service or another package''s (409). At least two different active tests (422 PACKAGE_TOO_SMALL, TEST_INACTIVE). Audited.'
      parameters:
        - $ref: "#/components/parameters/idempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/LabPackageInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                properties:
                  data: { $ref: '#/components/schemas/LabPackage' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /lab/packages/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Lab ]
      summary: Lab package with its tests
      description: 'Permission: lab.read'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                properties:
                  data: { $ref: '#/components/schemas/LabPackage' }
    patch:
      tags: [ Lab ]
      summary: Update a lab package
      description: 'Permission: lab.packages.manage. The price is changed on its service in the service master; bills already made keep the price they were made with. Audited with the changed fields.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/LabPackageUpdateInput'
                - $ref: '#/components/schemas/Versioned'
      responses:
        '200':
          description: Updated
          content:
            application/json:
              schema:
                type: object
                properties:
                  data: { $ref: '#/components/schemas/LabPackage' }
        '409': { $ref: '#/components/responses/Error' }
```

### 3e. Changed schemas

`LabOrderSummary`: add `outsourcedCount` and `outsourceOverdue` to `required` and `properties`. The
`required` line becomes:

```yaml
      required: [ id, orderNumber, patientId, patientName, uhid, source, status, createdAt, itemCount, outsourcedCount, outsourceOverdue ]
```

and add under `properties:` (after `hasCritical`):

```yaml
        outsourcedCount: { type: integer, description: 'Tests on the order at an outside lab and not yet received' }
        outsourceOverdue: { type: boolean, description: 'One of those is past its expected date' }
```

`LabOrderItemDetail`: add under `properties:` (after `status`; `required` unchanged):

```yaml
        packageId: { type: string, format: uuid, nullable: true, description: 'Set when the test came from a package; the package is what was billed' }
        packageName: { type: string, nullable: true }
        outsource: { oneOf: [ { $ref: '#/components/schemas/LabOutsourceDetail' }, { type: 'null' } ] }
```

`CreateLabOrderInput`: `testIds` is no longer required on its own (one of `testIds` / `packageIds`
must be non-empty; old clients that send only `testIds` keep working). Replace the whole schema with:

```yaml
    CreateLabOrderInput:
      type: object
      required: [ patientId ]
      description: 'Give at least one of testIds or packageIds.'
      properties:
        patientId: { type: string, format: uuid }
        source: { $ref: '#/components/schemas/LabOrderSource', default: WALK_IN }
        sourceId: { type: string, format: uuid, nullable: true }
        orderingDoctorId: { type: string, format: uuid, nullable: true }
        testIds:
          type: array
          default: []
          items: { type: string, format: uuid }
        packageIds:
          type: array
          default: []
          items: { type: string, format: uuid }
```

### 3f. New schemas

Add after `EnterResultItemInput` (before `PharmacyOverview`):

```yaml
    LabOutsourceDetail:
      type: object
      required: [ labName, sentAt, overdue ]
      properties:
        labName: { type: string }
        sentAt: { type: string, format: date-time }
        sentBy: { type: object, nullable: true, properties: { id: { type: string, format: uuid }, name: { type: string } } }
        expectedAt: { type: string, format: date-time, nullable: true }
        reference: { type: string, nullable: true, description: 'The outside lab''s own reference' }
        receivedAt: { type: string, format: date-time, nullable: true }
        receivedBy: { type: object, nullable: true, properties: { id: { type: string, format: uuid }, name: { type: string } } }
        overdue: { type: boolean, description: 'Not received and past expectedAt' }

    OutsourceLabItemsInput:
      type: object
      required: [ orderItemIds, labName ]
      properties:
        orderItemIds: { type: array, minItems: 1, items: { type: string, format: uuid } }
        labName: { type: string, minLength: 1, maxLength: 200 }
        sentAt: { type: string, format: date-time, description: 'Defaults to now' }
        expectedAt: { type: string, format: date-time, nullable: true }
        reference: { type: string, nullable: true, maxLength: 100 }

    LabPackageTest:
      type: object
      required: [ testId, code, name, sampleType, priceMinor, isActive ]
      properties:
        testId: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        sampleType: { $ref: '#/components/schemas/LabSampleType' }
        priceMinor: { type: integer, description: 'The test''s own price, in paise' }
        isActive: { type: boolean }

    LabPackage:
      type: object
      required: [ id, serviceId, code, name, priceMinor, testsTotalMinor, isActive, testCount, version, tests ]
      properties:
        id: { type: string, format: uuid }
        serviceId: { type: string, format: uuid, description: 'The LAB_TEST service that holds the package code, name and price' }
        code: { type: string }
        name: { type: string }
        priceMinor: { type: integer, description: 'The one package price, in paise (from the service)' }
        testsTotalMinor: { type: integer, description: 'What the tests would cost one by one, in paise' }
        description: { type: string, nullable: true }
        isActive: { type: boolean }
        testCount: { type: integer }
        version: { type: integer }
        tests:
          type: array
          items: { $ref: '#/components/schemas/LabPackageTest' }

    LabPackageInput:
      type: object
      required: [ serviceId, testIds ]
      properties:
        serviceId: { type: string, format: uuid }
        description: { type: string, nullable: true, maxLength: 500 }
        isActive: { type: boolean, default: true }
        testIds: { type: array, minItems: 2, maxItems: 100, items: { type: string, format: uuid } }

    LabPackageUpdateInput:
      type: object
      properties:
        description: { type: string, nullable: true, maxLength: 500 }
        isActive: { type: boolean }
        testIds: { type: array, minItems: 2, maxItems: 100, items: { type: string, format: uuid } }
```
