# Diet module: entries for the shared files

The `diet` module (backend `src/modules/diet`, schema `diet.prisma`, migration `20261206490000_diet`,
frontend `features/diet` and `app/(dashboard)/diet`) is built but does not edit shared files. Paste the
blocks below. After pasting: `npm run db:seed` (permissions, roles) and `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { dietRoutes } from './modules/diet/diet.routes.ts';
```

With the other event registrations' imports:

```ts
import { registerDietPatientsMerged } from './modules/diet/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(dietRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerDietPatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'diet.read': { module: 'diet', description: 'View diet types, the diet orders of admitted patients and the kitchen meal list (patient reads are audited)' },
  'diet.orders.manage': { module: 'diet', description: 'Order or stop the diet of an admitted patient (a new order replaces the current one)' },
  'diet.kitchen.manage': { module: 'diet', description: 'Mark meals served to patients on the kitchen meal list' },
  'diet.masters.manage': { module: 'diet', description: 'Add and edit diet types and their daily charge' },
```

Default role bundles (`DEFAULT_ROLES`). Add to the existing roles:

- `doctor`: `'diet.read'`, `'diet.orders.manage'`
- `nurse`: `'diet.read'`, `'diet.orders.manage'`

New role (after `blood_bank`):

```ts
  {
    key: 'dietitian',
    name: 'Dietitian',
    description: 'Diet types, diet orders of admitted patients and the kitchen meal list.',
    permissions: ['settings.read', 'patients.read', 'ipd.read', 'diet.read', 'diet.orders.manage', 'diet.kitchen.manage', 'diet.masters.manage'],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

None.

## 4. `backend/src/common/events.ts`

None. There is no IPD discharge event in `common/events.ts`, so an order counts as in force only
while it is `ACTIVE` and the admission's status (from `ipdService.admissionBrief`) is `ADMITTED`.
The kitchen list and the order screens drop discharged patients at once; the order row is left as is
(API field `inForce: false`). If IPD later publishes an `IpdPatientDischarged` event, diet can
subscribe and set the order to `STOPPED` with reason "Discharged".

## 5. Other modules

Nothing new is needed. Diet uses what is already exported: `ipdService.admissionBrief` (status,
patientId, ward and bed names), `patientsService.allergies` and `patientsService.briefs`,
`usersService.names`, `settingsService.getHospitalSummary`.

### Daily diet charge to billing: open

`DietType.dailyChargeMinor` (paise) and an optional `serviceId` are stored, but nothing is billed yet.
Billing has no "add one charge to a patient's bill" service: `billingService.changeRunningBill`
files every added line under category `PHARMACY`, and there is no billing event for a charge.
Proposed: billing adds a `category` (or `serviceId`) to `changeRunningBill`'s `add` lines, then diet
posts one line per patient-day (code `DIET-<type>`) to the admission's running bill (`admissionBrief().billId`)
from a daily job or at IPD discharge.

---

## 6. `frontend/shared/config/navigation.ts`

Import `Utensils` and `Salad` from `lucide-react`. In the group that holds the IPD / nursing links
(Patients), add:

```ts
      { href: "/diet/kitchen", label: "Kitchen meals", icon: Utensils, description: "Today's meals by ward with counts per diet, and mark served", permission: "diet.read" },
```

In "Hospital setup":

```ts
      { href: "/diet/types", label: "Diet types", icon: Salad, description: "Diets that can be ordered and their daily charge", permission: "diet.masters.manage" },
```

The per-admission diet order screen is `/diet/admissions/<admissionId>`; IPD's admission detail page
can link to it later (left for polish).

---

## 7. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Diet
```

Paths, just before `components:`:

```yaml
  /diet/types:
    get:
      tags: [ Diet ]
      summary: Diet types
      description: 'Permission: diet.read. Active types only unless includeInactive=true. Search by name.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: includeInactive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by, with a leading - for descending. Without it the list is A to Z by name.", schema: { type: string, enum: [ name, -name, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/DietType' } }
    post:
      tags: [ Diet ]
      summary: Add a diet type
      description: |
        Permission: diet.masters.manage.
        422 DUPLICATE_DIET_TYPE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/DietTypeInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/DietType' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /diet/types/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Diet ]
      summary: Edit a diet type, or take it out of use
      description: 'Permission: diet.masters.manage. 409 when the version is stale; 422 DUPLICATE_DIET_TYPE.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/DietTypeInput'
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
                  data: { $ref: '#/components/schemas/DietType' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /diet/admissions/{admissionId}:
    parameters:
      - { name: admissionId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ Diet ]
      summary: Diet orders of an admission, with the patient's allergies
      description: 'Permission: diet.read. Newest order first. Audited with the patientId.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AdmissionDiet' }
        '404': { $ref: '#/components/responses/Error' }
  /diet/admissions/{admissionId}/orders:
    parameters:
      - { name: admissionId, in: path, required: true, schema: { type: string, format: uuid } }
    post:
      tags: [ Diet ]
      summary: Order a diet for an admitted patient
      description: |
        Permission: diet.orders.manage. One active order per admission: the current one is superseded.
        An empty meals list means nil by mouth. startAt defaults to now.
        422 ADMISSION_NOT_ACTIVE, DIET_TYPE_INACTIVE, INVALID_DATE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/DietOrderInput' }
      responses:
        '201':
          description: Ordered
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/DietOrder' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /diet/orders/{id}/stop:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Diet ]
      summary: Stop a diet order
      description: 'Permission: diet.orders.manage. 409 when the version is stale; 422 ORDER_NOT_ACTIVE.'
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
          description: Stopped
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/DietOrder' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /diet/kitchen:
    get:
      tags: [ Diet ]
      summary: The kitchen meal list for a day
      description: 'Permission: diet.read. Admitted patients with a diet order in force on the day (default today in the hospital time zone), by ward and bed, with allergies, the meals ordered, served marks, and counts per meal, ward and diet type. Audited per patient.'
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
                  data: { $ref: '#/components/schemas/KitchenList' }
  /diet/kitchen/served:
    post:
      tags: [ Diet ]
      summary: Mark a meal served to a patient
      description: |
        Permission: diet.kitchen.manage.
        422 ORDER_NOT_ACTIVE, ADMISSION_NOT_ACTIVE, MEAL_NOT_ORDERED, ORDER_NOT_IN_FORCE, ALREADY_SERVED, INVALID_DATE (future day).
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ orderId, meal, date ]
              properties:
                orderId: { type: string, format: uuid }
                meal: { $ref: '#/components/schemas/DietMeal' }
                date: { type: string, format: date }
      responses:
        '201':
          description: Marked served
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/DietServing' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

Schemas, at the end of the file:

```yaml
    DietMeal:
      type: string
      enum: [ BREAKFAST, LUNCH, SNACKS, DINNER ]

    DietTexture:
      type: string
      enum: [ NORMAL, SOFT, MINCED, PUREED, LIQUID ]

    DietType:
      type: object
      required: [ id, name, description, dailyChargeMinor, serviceId, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string, example: Diabetic }
        description: { type: string, nullable: true }
        dailyChargeMinor: { type: integer, nullable: true, description: Daily charge in paise; null when not charged }
        serviceId: { type: string, format: uuid, nullable: true, description: The settings service the charge is billed as }
        isActive: { type: boolean }
        version: { type: integer }

    DietTypeInput:
      type: object
      required: [ name ]
      properties:
        name: { type: string, minLength: 2, maxLength: 80 }
        description: { type: string, nullable: true, maxLength: 300 }
        dailyChargeMinor: { type: integer, minimum: 0, nullable: true }
        serviceId: { type: string, format: uuid, nullable: true }

    DietOrderInput:
      type: object
      required: [ dietTypeId, meals ]
      properties:
        dietTypeId: { type: string, format: uuid }
        texture: { $ref: '#/components/schemas/DietTexture' }
        restrictions: { type: string, nullable: true, maxLength: 500 }
        meals: { type: array, maxItems: 4, items: { $ref: '#/components/schemas/DietMeal' } }
        startAt: { type: string, format: date-time, nullable: true }
        endAt: { type: string, format: date-time, nullable: true }
        notes: { type: string, nullable: true, maxLength: 500 }

    DietOrder:
      type: object
      required: [ id, admissionId, patientId, dietType, texture, restrictions, meals, startAt, endAt, notes, status, inForce, orderedBy, endedAt, endReason, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        admissionId: { type: string, format: uuid }
        patientId: { type: string, format: uuid }
        dietType:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string }
        texture: { $ref: '#/components/schemas/DietTexture' }
        restrictions: { type: string, nullable: true }
        meals: { type: array, items: { $ref: '#/components/schemas/DietMeal' } }
        startAt: { type: string, format: date-time }
        endAt: { type: string, format: date-time, nullable: true }
        notes: { type: string, nullable: true }
        status: { type: string, enum: [ ACTIVE, SUPERSEDED, STOPPED ] }
        inForce: { type: boolean, description: ACTIVE and the patient is still admitted }
        orderedBy:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        endedAt: { type: string, format: date-time, nullable: true }
        endReason: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    AdmissionDiet:
      type: object
      required: [ admission, allergies, orders ]
      properties:
        admission:
          type: object
          required: [ id, admissionNumber, patientId, status, wardName, bedCode ]
          properties:
            id: { type: string, format: uuid }
            admissionNumber: { type: string }
            patientId: { type: string, format: uuid }
            status: { type: string, enum: [ ADMITTED, DISCHARGED ] }
            wardName: { type: string }
            bedCode: { type: string }
        allergies: { type: array, items: { type: string } }
        orders: { type: array, items: { $ref: '#/components/schemas/DietOrder' } }

    DietServing:
      type: object
      required: [ orderId, admissionId, meal, date, servedAt, servedByName ]
      properties:
        orderId: { type: string, format: uuid }
        admissionId: { type: string, format: uuid }
        meal: { $ref: '#/components/schemas/DietMeal' }
        date: { type: string, format: date }
        servedAt: { type: string, format: date-time }
        servedByName: { type: string, nullable: true }

    KitchenList:
      type: object
      required: [ date, entries, counts ]
      properties:
        date: { type: string, format: date }
        entries:
          type: array
          items:
            type: object
            required: [ orderId, admissionId, admissionNumber, patientId, patientName, mrn, wardName, bedCode, dietType, texture, restrictions, notes, allergies, meals ]
            properties:
              orderId: { type: string, format: uuid }
              admissionId: { type: string, format: uuid }
              admissionNumber: { type: string }
              patientId: { type: string, format: uuid }
              patientName: { type: string }
              mrn: { type: string }
              wardName: { type: string }
              bedCode: { type: string }
              dietType:
                type: object
                required: [ id, name ]
                properties:
                  id: { type: string, format: uuid }
                  name: { type: string }
              texture: { $ref: '#/components/schemas/DietTexture' }
              restrictions: { type: string, nullable: true }
              notes: { type: string, nullable: true }
              allergies: { type: array, items: { type: string } }
              meals:
                type: array
                items:
                  type: object
                  required: [ meal, servedAt, servedByName ]
                  properties:
                    meal: { $ref: '#/components/schemas/DietMeal' }
                    servedAt: { type: string, format: date-time, nullable: true }
                    servedByName: { type: string, nullable: true }
        counts:
          type: array
          items:
            type: object
            required: [ meal, wardName, dietTypeId, dietTypeName, count ]
            properties:
              meal: { $ref: '#/components/schemas/DietMeal' }
              wardName: { type: string }
              dietTypeId: { type: string, format: uuid }
              dietTypeName: { type: string }
              count: { type: integer }
```

---

## 8. Docs

`docs/features.md`, IPD table: change

`| Diet orders to kitchen | Later | Nurses, dietitian |`

to

`| Diet orders to kitchen | v1 (built: diet types with a daily charge, one active diet order per admission with texture, restrictions and meals, allergies shown; kitchen meal list by ward and meal with counts per diet and mark served; billing of the daily charge is open) | Nurses, dietitian |`

No decision record needed. No env switch.

---

## Left for polish

- Billing of the daily diet charge (see section 5).
- A link from IPD's admission detail page to `/diet/admissions/<id>`.
- Kitchen: printable meal slips; undo of a served mark; choosing another ward-only view (the list is
  grouped by ward already and the counts table can be read per ward).
- Diet order screen: picking the admission from a list (today it opens from the kitchen list or by URL).
- Frontend screen tests for the order and kitchen screens (no money or stock changes, so skipped per the speed request).

---

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` passed. `npx tsc --noEmit`: the only diet errors are in
  `diet.routes.ts`, the four `diet.*` permission strings (fixed by section 2). `npx vitest run src/modules/diet`:
  8 tests passed (supersede, discharged admission refused, inactive type, discharged order not in force,
  kitchen list and counts, mark served once, meal not on order, duplicate type name).
- Frontend: `npx tsc --noEmit`: only `features/diet/contract-check.ts` fails until section 7 is pasted and
  `npm run gen:api` runs. `npx eslint features/diet "app/(dashboard)/diet"`: clean. `npx vitest run features/diet`:
  6 tests passed (schemas, and the diet type dialog, which changes the daily charge).
- `routes.test.ts` ("every route is documented") needs section 7 pasted.
