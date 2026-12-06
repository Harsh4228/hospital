# Billing extras (wave 5): entries for the shared files

Built in `backend/src/modules/billing`, on the already-applied migration `20261206450000_billing_extras`
(no new migration, no table changes):

- `package-coverage.ts`: the pure rule for package coverage. Included services go in at zero
  (`includedInPackage = true`) up to the included quantity across the bill. A line over the
  quantity is split, and the rest bills normally. Nothing is covered after `packageValidUntil`.
- `packages.repository.ts`, `packages.service.ts` and `packages.controller.ts`: package master CRUD
  (code, name, price, tax, validity days, exclusions, included services with quantities from the
  service master). It has version locking, a conflict on a duplicate code, idempotent POST through
  the router, audit, and deactivation with `isActive: false`. Apply and remove work on a draft bill only.
- `billing.service.ts`:
  - Draft edits (`updateBill`) now apply the bill's package coverage.
  - The running-bill paths keep `includedInPackage`.
  - `billDetail` returns `package`.
  - `recordPayment` takes an optional `tx`, for payment links later.
  - New `billingService.addCharge`.
- `billing.schemas.ts`: the package bodies and queries.
- `billing.routes.ts`: the package routes.
- `index.ts`: also exports `type AddChargeInput` and `packagesService`.

After pasting: `npm run db:seed` (permissions), then `npm run gen:api` in frontend.

---

## 1. `billingService.addCharge` (the shared add-charge function)

```ts
import { billingService } from '../billing/index.ts';

await billingService.addCharge(ctx, {
  patientId,              // required
  admissionId,            // optional: when set, the patient must have an open IPD running bill
  visitId,                // optional: named in the audit summary only
  serviceCode: 'DIET-01', // or serviceId: '<uuid>'  (an active service-master row)
  quantity: 1,            // whole number > 0
  note: 'Diet order DO-26-00012',
  source: 'DIET',         // DIET | AMBULANCE | BLOODBANK | INSURANCE ...
}, tx);                   // optional: runs inside the caller's transaction
// -> { billId, lines: [{ ...priced line, includedInPackage }] }
```

Target bill: the patient's draft IPD running bill. If there is none, the newest open OPD draft. If
there is none of those either, a new OPD draft (the same code path as `createVisitBill`). The bill
row is claimed first, so this runs one after the other with an IPD finalise. The line is priced on
the bill's tariff, and a service the bill's package still covers goes in at zero.
`BILL_NOT_DRAFT`, `NO_RUNNING_BILL` and `INVALID_SERVICE` are business-rule errors.
Lookup by `serviceCode` goes through `settingsService.listServices` with an exact code match. A
`settingsService.serviceByCode(ctx, code, db)` would be cleaner (settings owner, later).

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`, after `'billing.credit_notes.create'`:

```ts
  'billing.packages.manage': { module: 'billing', description: 'Create, edit and switch off fixed-price packages (surgeries and bundles)' },
  'billing.payment_links.manage': { module: 'billing', description: 'Create online payment links for a bill balance, mark them paid and cancel them' },
```

Default roles:
- `front_desk`: add `'billing.payment_links.manage'`
- `billing`: add `'billing.payment_links.manage'`, `'billing.packages.manage'`
- `management`: add `'billing.packages.manage'`

---

## 3. `backend/src/app.ts`

Nothing. The new routes are in the existing `billingRoutes`.

---

## 4. `backend/openapi.yaml`

Paths (just before `components:`):

```yaml
  /billing/packages:
    get:
      tags: [ Billing ]
      summary: Packages (fixed-price surgeries and bundles)
      description: 'Permission: billing.read.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: active, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/BillingPackage' } }
    post:
      tags: [ Billing ]
      summary: Create a package
      description: 'Permission: billing.packages.manage. 409 when the code is taken.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/BillingPackageInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BillingPackage' }
        '409': { $ref: '#/components/responses/Error' }
  /billing/packages/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Billing ]
      summary: One package with its included services
      description: 'Permission: billing.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BillingPackage' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Billing ]
      summary: Change or switch off a package
      description: 'Permission: billing.packages.manage. Code cannot change. Bills it is already on keep their copy. services, when sent, replaces the list.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/BillingPackageChanges'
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
                  data: { $ref: '#/components/schemas/BillingPackage' }
  /billing/bills/{id}/package:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Billing ]
      summary: Apply a package to a draft bill
      description: 'Permission: billing.bills.create. Adds one line at the package price. Included services on the bill, now and later, go in at zero up to the included quantity until the package validity ends. Errors: BILL_NOT_DRAFT, PACKAGE_ALREADY_APPLIED, PACKAGE_INACTIVE, STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - type: object
                  required: [ packageId ]
                  properties:
                    packageId: { type: string, format: uuid }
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
                  data: { $ref: '#/components/schemas/BillDetail' }
  /billing/bills/{id}/package/remove:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Billing ]
      summary: Remove the package from a draft bill
      description: 'Permission: billing.bills.create. Drops the package line and bills the covered services at the master price again.'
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
                  data: { $ref: '#/components/schemas/BillDetail' }
```

Schemas (end of file):

```yaml
    BillingPackageService:
      type: object
      required: [ serviceId, code, name, quantity ]
      properties:
        serviceId: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        quantity: { type: integer, minimum: 1 }

    BillingPackage:
      type: object
      required: [ id, code, name, priceMinor, taxName, taxRateBasisPoints, validityDays, exclusions, isActive, services, version ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        priceMinor: { type: integer, description: Package price in paise, before tax }
        taxName: { type: string, nullable: true }
        taxRateBasisPoints: { type: integer, description: 1800 = 18% }
        validityDays: { type: integer, description: Days after it is applied that included services stay covered }
        exclusions: { type: string, nullable: true }
        isActive: { type: boolean }
        services: { type: array, items: { $ref: '#/components/schemas/BillingPackageService' } }
        version: { type: integer }

    BillingPackageChanges:
      type: object
      properties:
        name: { type: string, minLength: 2, maxLength: 120 }
        priceMinor: { type: integer, minimum: 0, maximum: 1000000000 }
        taxName: { type: string, nullable: true, maxLength: 60 }
        taxRateBasisPoints: { type: integer, minimum: 0, maximum: 10000 }
        validityDays: { type: integer, minimum: 1, maximum: 365 }
        exclusions: { type: string, nullable: true, maxLength: 1000 }
        isActive: { type: boolean }
        services:
          type: array
          maxItems: 200
          items:
            type: object
            required: [ serviceId, quantity ]
            properties:
              serviceId: { type: string, format: uuid }
              quantity: { type: integer, minimum: 1, maximum: 1000 }

    BillingPackageInput:
      allOf:
        - $ref: '#/components/schemas/BillingPackageChanges'
        - type: object
          required: [ code, name, priceMinor ]
          properties:
            code: { type: string, maxLength: 20 }
```

Also add to existing schemas:
- `BillItem.properties`: `includedInPackage: { type: boolean, description: Charged at zero because the bill's package covers it }`
- `BillDetail` (second `allOf` object, `properties`):

```yaml
            package:
              type: object
              nullable: true
              properties:
                id: { type: string, format: uuid }
                name: { type: string }
                validUntil: { type: string, format: date-time, nullable: true }
                includes: { type: array, items: { type: object, properties: { serviceId: { type: string, format: uuid }, quantity: { type: integer } } } }
```

Frontend `features/billing/types.ts` then needs `includedInPackage: boolean` on `BillItem` and `package` on
`BillDetail`, or `contract-check.ts` fails after `gen:api` (left for polish, below).

---

## 5. `frontend/shared/config/navigation.ts`

In the Billing group, after Tariffs (import `Package` from `lucide-react`):

```ts
      { href: "/billing/packages", label: "Packages", icon: Package, description: "Fixed-price surgeries and bundles", permission: "billing.read" },
```

(Paste this only once the page exists; see "Left for polish".)

---

## 6. Env (decision 0021)

`backend/src/config/env.ts`, in the outside-services block:

```ts
  // Online payment links. Off: links are kept as not sent (placeholder URL) and staff mark them paid.
  PAYMENT_GATEWAY_ENABLED: booleanString.default(false),
```

`.env.example`:

```
# Online payment links through a gateway (off: staff mark links paid by hand)
PAYMENT_GATEWAY_ENABLED=false
```

---

## 7. Docs: `docs/features.md`

```
| Package billing (fixed-price surgeries) | Built (v1) | Billing | Package master; apply/remove on a draft bill; included services billed at zero up to the quantity within validity |
| Online payment links | Later | Patients | Table and enum exist (migration 20261206450000); service, routes and UI not built yet |
```

---

## 8. Left for polish

- **Payment links: not built.** The table, enum and `PAYMENT_GATEWAY_ENABLED` env are ready.
  `billingService.recordPayment(ctx, input, tx)` now accepts a transaction, so "mark paid" can record
  the payment and set the link `PAID` with its `paymentId` atomically. Still to build:
  `payment-links.service.ts` (create amount <= `dueOf(bill)` on a FINAL bill; provider `'none'`
  with a placeholder URL and `notSentReason` when the gateway is off; mark paid; cancel; lazy
  `EXPIRED` on read), routes under `/billing/bills/{id}/payment-links` and
  `/billing/payment-links/{id}/(paid|cancel)` with `billing.payment_links.manage`, openapi entries
  and the bill-page card.
- **Frontend: not built.** Still to build: the `/billing/packages` page (DataTable + form dialog,
  schema + schema test), "Apply package" / "Remove package" on the draft bill page, and the
  "in package" marker on lines. Also the `types.ts` additions (section 4).
- A removed package sets `packageId` to null but leaves the `packageIncludes` JSON in place.
  Coverage keys off `packageId`, so this is harmless. Clear it with `Prisma.DbNull` when polishing.
- When a package is applied, any discount on a line it now covers is dropped.
- The package line is found again on remove by code `PKG-<package code>` with no service id.

---

## Verification

- `npx prisma validate`: valid.
- `npx tsc --noEmit` (backend): the only billing errors are the two `billing.packages.manage` route
  lines in `billing.routes.ts`, expected until section 2 is pasted.
- `npx vitest run src/modules/billing`: 4 files, 51 tests passed. That includes the new
  `packages.service.test.ts` (5 tests).
- Frontend: no changes, so no checks run.
