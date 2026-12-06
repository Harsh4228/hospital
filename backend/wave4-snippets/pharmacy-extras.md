# pharmacy extras (wave 4): paste-ready additions to shared files

Module: `backend/src/modules/pharmacy` (additions only): the controlled-drug register, returns of
expired or near-expiry stock to the supplier, the expiry report, and generic substitute suggestions.
Schema `backend/src/database/schema/pharmacy.prisma`, migration `20261206400000_pharmacy_extras`.
Frontend `features/pharmacy`, routes `app/(dashboard)/pharmacy/register`, `register/print`,
`expiry`, `supplier-returns`, `supplier-returns/new`, `supplier-returns/[id]`.

Re-read each shared file just before you paste. Other sessions add to them too.

After pasting, run `npm run db:deploy && npm run db:seed` in the backend and `npm run gen:api` in the
frontend. Then run `npm run typecheck` and `npx tsc --noEmit`.

Until then you will see these errors:
- `pharmacy.routes.ts` does not type-check until the permissions are pasted. The errors are on lines
  43 and 48-51: `pharmacy.register.read` and `pharmacy.supplier_returns.manage` are not assignable to
  `Permission`.
- `features/pharmacy/contract-check.ts` does not type-check until the openapi changes are pasted and
  `gen:api` is run. The drift is in `schedule`, `witnessId`, `prescriberName` and
  `prescriberRegistrationNumber`.
- Until the id-format is pasted, `settingsService.nextId` is called with `'pharmacy_supplier_return' as never`.
  Once `pharmacy_supplier_return` is in `ID_SEQUENCES`, remove the `as never` in
  `pharmacy.service.ts`, in `createSupplierReturn`.

No `app.ts` change is needed: the new routes are in the existing `pharmacy.routes.ts`. There is no
new domain event either.

---

## 1. `backend/src/modules/settings/id-formats.ts`

The brief named the key `pharmacy_return`, but that key already exists: it numbers patient and ward
returns (`PH-RET`). The supplier return uses a new key, so the two series stay separate. Add it in
`ID_SEQUENCES`, after `pharmacy_indent`:

```ts
  pharmacy_supplier_return: { label: 'Pharmacy return to supplier', prefix: 'PH-SRT', resetRule: 'FINANCIAL_YEAR', padding: 5 },
```

If you want the key to be literally `pharmacy_return` instead, rename the existing one. That breaks
the `PH-RET` series already issued, so it is not recommended.

---

## 2. `backend/src/modules/auth/permissions.ts`

### In `PERMISSIONS`, after `'pharmacy.indents.create'`:

```ts
  'pharmacy.register.read': { module: 'pharmacy', description: 'View and print the controlled-drug register (Schedule H, H1, X, NDPS); audited as a read of each patient named' },
  'pharmacy.supplier_returns.manage': { module: 'pharmacy', description: 'Return expired or near-expiry stock to suppliers: draft, send (takes stock) and record the credit' },
```

### Role bundles

In the `pharmacist` permissions, after `'pharmacy.indents.read'`:

```ts
      'pharmacy.register.read',
      'pharmacy.supplier_returns.manage',
```

In the `management` permissions, after `'radiology.read'` or at the end of the list:

```ts
      'pharmacy.register.read',
```

Admin gets them through `ALL_PERMISSIONS`.

---

## 3. `backend/openapi.yaml`

### Paths: paste just before `components:`

```yaml
  # ============================================================================
  # Pharmacy extras (wave 4): controlled-drug register, returns to supplier,
  # expiry report, generic substitutes.
  # ============================================================================

  /pharmacy/register:
    get:
      tags: [ Pharmacy ]
      summary: Controlled-drug register
      description: 'Permission: pharmacy.register.read. One row per stock change of a scheduled medicine (purchase, dispense, sale, patient return, adjustment, wastage, return to supplier), oldest first, with the batch balance after it. from/to are hospital-local days. Each patient named is audited as a read of their record.'
      parameters:
        - $ref: '#/components/parameters/page'
        - { name: pageSize, in: query, schema: { type: integer, minimum: 1, maximum: 500, default: 100 } }
        - { name: medicineId, in: query, schema: { type: string, format: uuid } }
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/PharmacyRegisterEntry' } }

  /pharmacy/expiry-report:
    get:
      tags: [ Pharmacy ]
      summary: Batches expiring within 30, 60 or 90 days, valued at cost
      description: 'Permission: pharmacy.read. Batches in stock expiring on or before today + days in the hospital time zone. Expired batches are included and flagged. The summary covers the whole window, not only the page.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: days, in: query, schema: { type: string, enum: [ '30', '60', '90' ], default: '30' } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { $ref: '#/components/schemas/PharmacyExpiryReport' }

  /pharmacy/medicines/{id}/substitutes:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Pharmacy ]
      summary: Generic substitutes in stock
      description: 'Permission: pharmacy.dispense. Other active medicines with the same generic name and strength (case-insensitive) that have unexpired stock. Empty when the medicine has no generic name.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/PharmacySubstitute' } }
        '404': { $ref: '#/components/responses/Error' }

  /pharmacy/witnesses:
    get:
      tags: [ Pharmacy ]
      summary: Staff who can witness wastage
      description: 'Permission: pharmacy.stock.adjust. Active logins of the hospital other than the caller (at most 50), searched by name.'
      parameters:
        - $ref: '#/components/parameters/search'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/PharmacyWitness' } }

  /pharmacy/supplier-returns:
    get:
      tags: [ Pharmacy ]
      summary: Returns to suppliers
      description: 'Permission: pharmacy.read. Newest first; sort by createdAt or returnNumber.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ DRAFT, SENT, CREDITED ] } }
        - { name: supplierId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, schema: { type: string, enum: [ createdAt, -createdAt, returnNumber, -returnNumber ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/PharmacySupplierReturnSummary' } }
    post:
      tags: [ Pharmacy ]
      summary: Draft a return of expired or near-expiry stock
      description: 'Permission: pharmacy.supplier_returns.manage. Saved as DRAFT, with no stock taken yet. Each batch must be expired or expire within 90 days (422 NOT_NEAR_EXPIRY). A quantity above the stock on hand gives 422 INSUFFICIENT_STOCK, and an inactive supplier gives 422 INVALID_SUPPLIER. Lines are valued at the batch unit cost, in paise.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CreatePharmacySupplierReturnInput' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PharmacySupplierReturnDetail' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }

  /pharmacy/supplier-returns/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Pharmacy ]
      summary: One return to a supplier
      description: 'Permission: pharmacy.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PharmacySupplierReturnDetail' }
        '404': { $ref: '#/components/responses/Error' }

  /pharmacy/supplier-returns/{id}/send:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Pharmacy ]
      summary: Mark a return sent and take the stock
      description: 'Permission: pharmacy.supplier_returns.manage. DRAFT to SENT. Every line comes off its batch in one transaction, all or none (422 INSUFFICIENT_STOCK). It writes a SUPPLIER_RETURN movement and, for scheduled medicines, a register row. A return already sent gives 422 RETURN_NOT_DRAFT. Optimistic locking: 409 STALE_RECORD.'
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
                  data: { $ref: '#/components/schemas/PharmacySupplierReturnDetail' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }

  /pharmacy/supplier-returns/{id}/credit:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Pharmacy ]
      summary: Record the supplier's credit
      description: 'Permission: pharmacy.supplier_returns.manage. SENT to CREDITED, with the credit in paise. It cannot be more than the value at cost (422 CREDIT_OVER_VALUE). A return not in SENT gives 422 RETURN_NOT_SENT. Optimistic locking: 409 STALE_RECORD.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CreditPharmacySupplierReturnInput' }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PharmacySupplierReturnDetail' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

### Changes to existing paths

These are description-only edits to existing paths. Replace each description in place.

- `/pharmacy/dispense` `post`:
  `'Permission: pharmacy.dispense. Deducts stock (FEFO), warns on allergy, creates billing bill and sales record. A scheduled medicine (H, H1, X, NDPS) needs the prescriber''s name and registration number for the controlled-drug register. When they are not sent, the visit doctor''s staff record is used, and 422 PRESCRIBER_REQUIRED follows when it has none.'`
- `/pharmacy/sales` `post` and `/pharmacy/indents/{id}/dispense` `post`: append
  `' A scheduled medicine needs prescriberName and prescriberRegistrationNumber (422 PRESCRIBER_REQUIRED).'`
- `/pharmacy/adjustments` `post`:
  `'Permission: pharmacy.stock.adjust. Add, remove, count correction, write-off expired, or WASTAGE. WASTAGE needs witnessId, an active staff user who is not the caller (422 WITNESS_REQUIRED, WITNESS_SELF, INVALID_WITNESS). A scheduled medicine must name its batch (422 BATCH_REQUIRED).'`

### Changes to existing schemas

These fields are added inside existing schemas.

`PharmacyMedicineSummary` `properties` (this covers `PharmacyMedicineDetail` too):

```yaml
        schedule: { type: string, enum: [ H, H1, X, NDPS ], nullable: true, description: Controlled-drug schedule; null when not controlled }
```

`CreatePharmacyMedicineInput` and `UpdatePharmacyMedicineInput` `properties`:

```yaml
        schedule: { type: string, enum: [ H, H1, X, NDPS ], nullable: true }
```

`CreatePharmacyAdjustmentInput`: replace `kind`, and add `witnessId`:

```yaml
        kind: { type: string, enum: [ ADD, REMOVE, COUNT, WRITE_OFF_EXPIRED, WASTAGE ] }
        witnessId: { type: string, format: uuid, nullable: true, description: Required for WASTAGE; another active staff user }
```

`PharmacyAdjustmentDetail` `properties`:

```yaml
        witnessId: { type: string, format: uuid, nullable: true }
```

Add these to the `properties` of `DispensePrescriptionInput`, `CreatePharmacySaleInput` and
`DispensePharmacyIndentInput`:

```yaml
        prescriberName: { type: string, nullable: true, maxLength: 120, description: Required for a scheduled medicine; written to the controlled-drug register }
        prescriberRegistrationNumber: { type: string, nullable: true, maxLength: 60 }
```

### New schemas: add at the end of `components.schemas`

```yaml
    PharmacyDrugSchedule:
      type: string
      enum: [ H, H1, X, NDPS ]

    PharmacyRegisterEntry:
      type: object
      required: [ id, createdAt, medicineId, medicineCode, medicineName, strength, schedule, batchId, batchNumber, expiryDate, entryType, quantity, batchBalanceAfter, referenceId, referenceNumber, patientId, patientName, uhid, prescriberName, prescriberRegistrationNumber, witnessName, recordedByName, note ]
      properties:
        id: { type: string, format: uuid }
        createdAt: { type: string, format: date-time }
        medicineId: { type: string, format: uuid }
        medicineCode: { type: string }
        medicineName: { type: string }
        strength: { type: string, nullable: true }
        schedule: { $ref: '#/components/schemas/PharmacyDrugSchedule' }
        batchId: { type: string, format: uuid }
        batchNumber: { type: string }
        expiryDate: { type: string, format: date }
        entryType: { type: string, enum: [ PURCHASE, DISPENSE, SALE, RETURN, ADJUSTMENT, WASTAGE, SUPPLIER_RETURN ] }
        quantity: { type: integer, description: Signed; received is positive, issued or removed negative }
        batchBalanceAfter: { type: integer }
        referenceId: { type: string, format: uuid }
        referenceNumber: { type: string }
        patientId: { type: string, format: uuid, nullable: true }
        patientName: { type: string, nullable: true }
        uhid: { type: string, nullable: true }
        prescriberName: { type: string, nullable: true }
        prescriberRegistrationNumber: { type: string, nullable: true }
        witnessName: { type: string, nullable: true }
        recordedByName: { type: string, nullable: true }
        note: { type: string, nullable: true }

    PharmacyExpiryRow:
      type: object
      required: [ id, medicineId, medicineCode, medicineName, schedule, batchNumber, expiryDate, daysToExpiry, quantity, unitCostMinor, costValueMinor, isExpired ]
      properties:
        id: { type: string, format: uuid }
        medicineId: { type: string, format: uuid }
        medicineCode: { type: string }
        medicineName: { type: string }
        schedule: { type: string, enum: [ H, H1, X, NDPS ], nullable: true }
        batchNumber: { type: string }
        expiryDate: { type: string, format: date }
        daysToExpiry: { type: integer, description: Negative when already expired }
        quantity: { type: integer }
        unitCostMinor: { type: integer }
        costValueMinor: { type: integer }
        isExpired: { type: boolean }

    PharmacyExpiryReport:
      allOf:
        - $ref: '#/components/schemas/PageMeta'
        - type: object
          required: [ data, summary ]
          properties:
            data: { type: array, items: { $ref: '#/components/schemas/PharmacyExpiryRow' } }
            summary:
              type: object
              required: [ days, until, costValueMinor, expiredCostValueMinor ]
              properties:
                days: { type: integer, enum: [ 30, 60, 90 ] }
                until: { type: string, format: date }
                costValueMinor: { type: integer }
                expiredCostValueMinor: { type: integer }

    PharmacySubstitute:
      type: object
      required: [ id, code, name, genericName, strength, form, unit, priceMinor, taxPercent, schedule, availableStock, firstBatchId ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        genericName: { type: string, nullable: true }
        strength: { type: string, nullable: true }
        form: { type: string }
        unit: { type: string }
        priceMinor: { type: integer }
        taxPercent: { type: integer }
        schedule: { type: string, enum: [ H, H1, X, NDPS ], nullable: true }
        availableStock: { type: integer }
        firstBatchId: { type: string, format: uuid, nullable: true }

    PharmacyWitness:
      type: object
      required: [ id, fullName ]
      properties:
        id: { type: string, format: uuid }
        fullName: { type: string }

    PharmacySupplierReturnSummary:
      type: object
      required: [ id, returnNumber, supplierId, supplierName, status, reason, totalMinor, creditAmountMinor, lineCount, createdAt, sentAt, creditedAt ]
      properties:
        id: { type: string, format: uuid }
        returnNumber: { type: string }
        supplierId: { type: string, format: uuid }
        supplierName: { type: string }
        status: { type: string, enum: [ DRAFT, SENT, CREDITED ] }
        reason: { type: string }
        totalMinor: { type: integer, description: Value at cost, paise }
        creditAmountMinor: { type: integer, nullable: true }
        lineCount: { type: integer }
        createdAt: { type: string, format: date-time }
        sentAt: { type: string, format: date-time, nullable: true }
        creditedAt: { type: string, format: date-time, nullable: true }

    PharmacySupplierReturnLine:
      type: object
      required: [ id, medicineId, medicineCode, medicineName, batchId, batchNumber, expiryDate, quantity, unitCostMinor, lineTotalMinor ]
      properties:
        id: { type: string, format: uuid }
        medicineId: { type: string, format: uuid }
        medicineCode: { type: string }
        medicineName: { type: string }
        batchId: { type: string, format: uuid }
        batchNumber: { type: string }
        expiryDate: { type: string, format: date }
        quantity: { type: integer }
        unitCostMinor: { type: integer }
        lineTotalMinor: { type: integer }

    PharmacySupplierReturnDetail:
      allOf:
        - $ref: '#/components/schemas/PharmacySupplierReturnSummary'
        - type: object
          required: [ note, creditNoteNumber, createdByName, sentByName, creditedByName, version, lines ]
          properties:
            note: { type: string, nullable: true }
            creditNoteNumber: { type: string, nullable: true }
            createdByName: { type: string, nullable: true }
            sentByName: { type: string, nullable: true }
            creditedByName: { type: string, nullable: true }
            version: { type: integer }
            lines: { type: array, items: { $ref: '#/components/schemas/PharmacySupplierReturnLine' } }

    CreatePharmacySupplierReturnInput:
      type: object
      required: [ supplierId, reason, lines ]
      properties:
        supplierId: { type: string, format: uuid }
        reason: { type: string, minLength: 1, maxLength: 300 }
        note: { type: string, nullable: true, maxLength: 300 }
        lines:
          type: array
          minItems: 1
          maxItems: 100
          description: Each batch once
          items:
            type: object
            required: [ batchId, quantity ]
            properties:
              batchId: { type: string, format: uuid }
              quantity: { type: integer, minimum: 1 }

    CreditPharmacySupplierReturnInput:
      type: object
      required: [ version, creditAmountMinor ]
      properties:
        version: { type: integer }
        creditAmountMinor: { type: integer, minimum: 0, description: Paise; at most the return's totalMinor }
        creditNoteNumber: { type: string, nullable: true, maxLength: 50 }
```

After `gen:api`, add these lines to `frontend/features/pharmacy/contract-check.ts`, to the tuple and
its `true` list:
`SameFields<PharmacyRegisterEntry, ApiSchema<"PharmacyRegisterEntry">>`,
`SameFields<PharmacySupplierReturnDetail, ApiSchema<"PharmacySupplierReturnDetail">>`,
`SameFields<PharmacySubstitute, ApiSchema<"PharmacySubstitute">>`.

---

## 4. `frontend/shared/config/navigation.ts`

Add to the lucide-react import list. All three icons are installed: `dist/esm/icons/shield-alert.mjs`,
`calendar-x.mjs` and `truck.mjs`.

```ts
  CalendarX,
  ShieldAlert,
  Truck,
```

Items go in the "Pharmacy" group, after the `/pharmacy/batches` entry:

```ts
      { href: "/pharmacy/expiry", label: "Expiry report", icon: CalendarX, description: "Stock expiring in 30, 60 or 90 days, valued at cost", permission: "pharmacy.read" },
      { href: "/pharmacy/supplier-returns", label: "Supplier returns", icon: Truck, description: "Expired and near-expiry stock sent back, and the credit", permission: "pharmacy.read" },
      { href: "/pharmacy/register", label: "Controlled drugs", icon: ShieldAlert, description: "Schedule H, H1, X and NDPS register, with a print view", permission: "pharmacy.register.read" },
```
