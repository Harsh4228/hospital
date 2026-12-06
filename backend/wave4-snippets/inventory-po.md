# Inventory extras: purchase orders and vendor returns: entries for the shared files

Built in the existing `inventory` module: backend `src/modules/inventory/purchase-orders.{repository,schemas,service,controller}.ts`
(+ `purchase-orders.service.test.ts`), routes added to `inventory.routes.ts`, goods receipt extended in
`inventory.service.ts` / `inventory.schemas.ts` / `inventory.repository.ts`; schema added to `inventory.prisma`; migration
`20261206420000_inventory_po`; frontend `features/inventory` (`po-types.ts`, `api/po-api.ts`, `hooks/use-purchase-orders.ts`,
`schemas/po-schemas.ts`, components `purchase-orders-page`, `purchase-order-form-page`, `purchase-order-detail-page`,
`vendor-returns-page`, `vendor-return-form-page`; `receive-goods-page` takes `?po=`), routes
`app/(dashboard)/inventory/purchase-orders/{page,new,[id]}` and `app/(dashboard)/inventory/vendor-returns/{page,new}`.

After pasting: `npm run db:seed` (permissions, roles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

Nothing new: the routes live in the existing `inventoryRoutes`.

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`, after `'inventory.indents.issue'`:

```ts
  'inventory.po.manage': { module: 'inventory', description: 'Draft, edit, submit and cancel purchase orders to suppliers' },
  'inventory.po.approve': { module: 'inventory', description: 'Approve or reject submitted purchase orders (never your own)' },
  'inventory.returns.manage': { module: 'inventory', description: 'Return received stock to a supplier (stock goes down)' },
```

Default roles (`DEFAULT_ROLES`):

- `store`: add `'inventory.po.manage'`, `'inventory.returns.manage'`
- `management`: add `'inventory.po.approve'`
- `admin` gets everything through `ALL_PERMISSIONS`. There is no purchase role today.

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`, after `inventory_adjustment`:

```ts
  inventory_po: { label: 'Purchase order', prefix: 'PO', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  inventory_return: { label: 'Vendor return', prefix: 'VR', resetRule: 'FINANCIAL_YEAR', padding: 5 },
```

---

## 4. `backend/src/common/events.ts`

Nothing new (vendor returns reuse `InventoryStockLow`).

---

## 5. `frontend/shared/config/navigation.ts`

Import `FileText` and `Undo2` from `lucide-react`. In the store group, after "Goods received":

```ts
      { href: "/inventory/purchase-orders", label: "Purchase orders", icon: FileText, description: "Orders to suppliers and their approval", permission: "inventory.read" },
      { href: "/inventory/vendor-returns", label: "Vendor returns", icon: Undo2, description: "Stock sent back to suppliers", permission: "inventory.read" },
```

---

## 6. `backend/openapi.yaml`

No new tag (uses `Inventory`).

### 6a. Change the existing `PurchaseInput`, `PurchaseDetail` and the GRN movement enum

In `components.schemas.PurchaseInput.properties`, add:

```yaml
        purchaseOrderId: { type: string, format: uuid, nullable: true, description: 'Receive against this APPROVED or PARTIALLY_RECEIVED purchase order; then every line needs purchaseOrderLineId' }
```

and in `PurchaseInput.properties.lines.items.properties` add:

```yaml
              purchaseOrderLineId: { type: string, format: uuid, nullable: true, description: The purchase order line this receives against }
```

In `components.schemas.PurchaseDetail.properties`, add:

```yaml
        purchaseOrderId: { type: string, format: uuid, nullable: true }
        purchaseOrder: { type: object, nullable: true, properties: { id: { type: string, format: uuid }, poNumber: { type: string } } }
```

In `InventoryItemDetail` movements, change `type: { type: string, enum: [ RECEIPT, ISSUE, ADJUSTMENT ] }` to
`enum: [ RECEIPT, ISSUE, ADJUSTMENT, RETURN ]`.

In `POST /inventory/purchases`, change the 422 description to
`'INVALID_SUPPLIER, INVALID_ITEM, INACTIVE_ITEM, EXPIRED_BATCH, PO_WRONG_STATUS, PO_SUPPLIER_MISMATCH or MORE_THAN_ORDERED'` and add:

```yaml
        '409':
          description: 'STALE_RECORD: another delivery was recorded against the purchase order at the same time. Reload and try again.'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
```

### 6b. Paths (just before `components:`)

```yaml
  /inventory/purchase-orders:
    get:
      tags: [ Inventory ]
      summary: Purchase orders, newest first
      description: 'Permission: inventory.read. Search by PO number or supplier name.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ createdAt, -createdAt, poNumber, -poNumber, expectedDate, -expectedDate, totalMinor, -totalMinor ] } }
        - { name: status, in: query, schema: { $ref: '#/components/schemas/PurchaseOrderStatus' } }
        - { name: supplierId, in: query, schema: { type: string, format: uuid } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/PurchaseOrderSummary' } }
    post:
      tags: [ Inventory ]
      summary: Draft a purchase order
      description: 'Permission: inventory.po.manage. Saved as DRAFT; the number (PO-...) comes from the ID formats. Totals are worked out from the lines.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/PurchaseOrderInput' }
      responses:
        '201':
          description: Drafted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422':
          description: 'INVALID_SUPPLIER, INVALID_ITEM or INACTIVE_ITEM'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/purchase-orders/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Inventory ]
      summary: One purchase order with its lines, what is still open and the goods received against it
      description: 'Permission: inventory.read'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ Inventory ]
      summary: Edit a draft purchase order
      description: 'Permission: inventory.po.manage. Only while DRAFT; send the whole order and the version loaded. The lines are replaced.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/Versioned'
                - $ref: '#/components/schemas/PurchaseOrderInput'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '409':
          description: 'STALE_RECORD: someone saved this record after you loaded it (details.currentVersion). Reload and try again.'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
        '422':
          description: 'PO_WRONG_STATUS (not a draft), INVALID_SUPPLIER, INVALID_ITEM or INACTIVE_ITEM'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/purchase-orders/{id}/submit:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Inventory ]
      summary: Send a draft purchase order for approval
      description: 'Permission: inventory.po.manage. DRAFT to SUBMITTED.'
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
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '409':
          description: 'STALE_RECORD: someone saved this record after you loaded it (details.currentVersion). Reload and try again.'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
        '422':
          description: PO_WRONG_STATUS
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/purchase-orders/{id}/approve:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Inventory ]
      summary: Approve a submitted purchase order
      description: 'Permission: inventory.po.approve. SUBMITTED to APPROVED. 403 if you drafted the order yourself.'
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
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '403': { $ref: '#/components/responses/Error' }
        '409':
          description: 'STALE_RECORD: someone saved this record after you loaded it (details.currentVersion). Reload and try again.'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
        '422':
          description: PO_WRONG_STATUS
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/purchase-orders/{id}/reject:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Inventory ]
      summary: Reject a submitted purchase order, with a reason
      description: 'Permission: inventory.po.approve. SUBMITTED to REJECTED. 403 if you drafted the order yourself.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/Versioned'
                - type: object
                  required: [ reason ]
                  properties:
                    reason: { type: string, minLength: 1, maxLength: 500 }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '403': { $ref: '#/components/responses/Error' }
        '409':
          description: 'STALE_RECORD: someone saved this record after you loaded it (details.currentVersion). Reload and try again.'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
        '422':
          description: PO_WRONG_STATUS
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/purchase-orders/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Inventory ]
      summary: Cancel a purchase order before anything is received
      description: 'Permission: inventory.po.manage. From DRAFT, SUBMITTED or APPROVED.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/Versioned'
                - type: object
                  properties:
                    reason: { type: string, nullable: true, maxLength: 500 }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/PurchaseOrderDetail' }
        '409':
          description: 'STALE_RECORD: someone saved this record after you loaded it (details.currentVersion). Reload and try again.'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
        '422':
          description: PO_WRONG_STATUS
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/vendor-returns:
    get:
      tags: [ Inventory ]
      summary: Stock returned to suppliers, newest first
      description: 'Permission: inventory.read. Search by return number or supplier name.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ returnedAt, -returnedAt, returnNumber, -returnNumber ] } }
        - { name: supplierId, in: query, schema: { type: string, format: uuid } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/VendorReturnSummary' } }
    post:
      tags: [ Inventory ]
      summary: Return stock to a supplier
      description: 'Permission: inventory.returns.manage. Takes each quantity out of the named batch; stock goes down and a RETURN movement is recorded. The number (VR-...) comes from the ID formats.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/VendorReturnInput' }
      responses:
        '201':
          description: Returned
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/VendorReturnDetail' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422':
          description: 'INVALID_SUPPLIER, INVALID_BATCH or INSUFFICIENT_STOCK'
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }

  /inventory/vendor-returns/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Inventory ]
      summary: One vendor return with its batches
      description: 'Permission: inventory.read'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/VendorReturnDetail' }
        '404': { $ref: '#/components/responses/Error' }

```

### 6c. Schemas (end of file, under `components.schemas`)

```yaml
    PurchaseOrderStatus:
      type: string
      enum: [ DRAFT, SUBMITTED, APPROVED, REJECTED, PARTIALLY_RECEIVED, RECEIVED, CANCELLED ]
    PersonRef:
      type: object
      nullable: true
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string, nullable: true }
    PurchaseOrderInput:
      type: object
      required: [ supplierId, lines ]
      properties:
        supplierId: { type: string, format: uuid }
        expectedDate: { type: string, format: date, nullable: true }
        notes: { type: string, nullable: true, maxLength: 1000 }
        lines:
          type: array
          minItems: 1
          description: Each item once
          items:
            type: object
            required: [ itemId, quantity, unitRateMinor ]
            properties:
              itemId: { type: string, format: uuid }
              quantity: { type: integer, minimum: 1 }
              unitRateMinor: { type: integer, minimum: 0, description: Paise per unit before tax }
              taxRateBasisPoints: { type: integer, minimum: 0, maximum: 10000, default: 0, description: '1800 is 18%' }
    PurchaseOrderSummary:
      type: object
      required: [ id, poNumber, supplier, status, expectedDate, subtotalMinor, taxMinor, totalMinor, lineCount, createdBy, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        poNumber: { type: string, example: PO-26-27-00001 }
        supplier: { type: object, required: [ id, name ], properties: { id: { type: string, format: uuid }, name: { type: string } } }
        status: { $ref: '#/components/schemas/PurchaseOrderStatus' }
        expectedDate: { type: string, format: date, nullable: true }
        subtotalMinor: { type: integer, description: Paise before tax }
        taxMinor: { type: integer }
        totalMinor: { type: integer }
        lineCount: { type: integer }
        createdBy: { $ref: '#/components/schemas/PersonRef' }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
    PurchaseOrderDetail:
      type: object
      required: [ id, poNumber, supplier, status, expectedDate, notes, subtotalMinor, taxMinor, totalMinor, createdBy, createdAt, submittedBy, submittedAt, approvedBy, approvedAt, rejectedBy, rejectedAt, rejectionReason, cancelledBy, cancelledAt, cancelReason, version, lines, receipts ]
      properties:
        id: { type: string, format: uuid }
        poNumber: { type: string }
        supplier: { type: object, required: [ id, name ], properties: { id: { type: string, format: uuid }, name: { type: string } } }
        status: { $ref: '#/components/schemas/PurchaseOrderStatus' }
        expectedDate: { type: string, format: date, nullable: true }
        notes: { type: string, nullable: true }
        subtotalMinor: { type: integer }
        taxMinor: { type: integer }
        totalMinor: { type: integer }
        createdBy: { $ref: '#/components/schemas/PersonRef' }
        createdAt: { type: string, format: date-time }
        submittedBy: { $ref: '#/components/schemas/PersonRef' }
        submittedAt: { type: string, format: date-time, nullable: true }
        approvedBy: { $ref: '#/components/schemas/PersonRef' }
        approvedAt: { type: string, format: date-time, nullable: true }
        rejectedBy: { $ref: '#/components/schemas/PersonRef' }
        rejectedAt: { type: string, format: date-time, nullable: true }
        rejectionReason: { type: string, nullable: true }
        cancelledBy: { $ref: '#/components/schemas/PersonRef' }
        cancelledAt: { type: string, format: date-time, nullable: true }
        cancelReason: { type: string, nullable: true }
        version: { type: integer }
        lines:
          type: array
          items:
            type: object
            required: [ id, item, quantityOrdered, quantityReceived, quantityOpen, unitRateMinor, taxRateBasisPoints, lineSubtotalMinor, lineTaxMinor, lineTotalMinor ]
            properties:
              id: { type: string, format: uuid }
              item: { $ref: '#/components/schemas/InventoryItemRef' }
              quantityOrdered: { type: integer }
              quantityReceived: { type: integer }
              quantityOpen: { type: integer, description: Ordered minus received; a goods received note may take at most this }
              unitRateMinor: { type: integer }
              taxRateBasisPoints: { type: integer }
              lineSubtotalMinor: { type: integer }
              lineTaxMinor: { type: integer }
              lineTotalMinor: { type: integer }
        receipts:
          type: array
          description: Goods received notes against this order
          items:
            type: object
            required: [ id, purchaseNumber, receivedAt, totalMinor ]
            properties:
              id: { type: string, format: uuid }
              purchaseNumber: { type: string }
              receivedAt: { type: string, format: date-time }
              totalMinor: { type: integer }
    VendorReturnReason:
      type: string
      enum: [ DAMAGED, EXPIRED, WRONG_ITEM, QUALITY_ISSUE, EXCESS, OTHER ]
    VendorReturnInput:
      type: object
      required: [ supplierId, reason, lines ]
      properties:
        supplierId: { type: string, format: uuid }
        reason: { $ref: '#/components/schemas/VendorReturnReason' }
        note: { type: string, nullable: true, maxLength: 500 }
        lines:
          type: array
          minItems: 1
          description: Each batch once
          items:
            type: object
            required: [ batchId, quantity ]
            properties:
              batchId: { type: string, format: uuid }
              quantity: { type: integer, minimum: 1 }
    VendorReturnSummary:
      type: object
      required: [ id, returnNumber, supplier, reason, note, totalMinor, returnedAt, lineCount ]
      properties:
        id: { type: string, format: uuid }
        returnNumber: { type: string, example: VR-26-27-00001 }
        supplier: { type: object, required: [ id, name ], properties: { id: { type: string, format: uuid }, name: { type: string } } }
        reason: { $ref: '#/components/schemas/VendorReturnReason' }
        note: { type: string, nullable: true }
        totalMinor: { type: integer, description: Paise, at the batches' cost }
        returnedAt: { type: string, format: date-time }
        lineCount: { type: integer }
    VendorReturnDetail:
      type: object
      required: [ id, returnNumber, supplier, reason, note, totalMinor, returnedAt, returnedBy, lines ]
      properties:
        id: { type: string, format: uuid }
        returnNumber: { type: string }
        supplier: { type: object, required: [ id, name ], properties: { id: { type: string, format: uuid }, name: { type: string } } }
        reason: { $ref: '#/components/schemas/VendorReturnReason' }
        note: { type: string, nullable: true }
        totalMinor: { type: integer }
        returnedAt: { type: string, format: date-time }
        returnedBy: { $ref: '#/components/schemas/PersonRef' }
        lines:
          type: array
          items:
            type: object
            required: [ id, item, batchId, batchNumber, expiryDate, quantity, unitCostMinor, lineTotalMinor ]
            properties:
              id: { type: string, format: uuid }
              item: { $ref: '#/components/schemas/InventoryItemRef' }
              batchId: { type: string, format: uuid }
              batchNumber: { type: string, nullable: true }
              expiryDate: { type: string, format: date, nullable: true }
              quantity: { type: integer }
              unitCostMinor: { type: integer }
              lineTotalMinor: { type: integer }
```

(If a `PersonRef` schema already exists by the time you paste, drop this one and keep the existing one if it has the same shape.)

---

## 7. Frontend follow-up after `gen:api`

`frontend/features/inventory/types.ts`: add `purchaseOrderId: string | null` and
`purchaseOrder: { id: string; poNumber: string } | null` to `PurchaseDetail`, and `"RETURN"` to `StockMovement["type"]`
(and a `RETURN: null` entry to `REFERENCE_HREF` plus a "Returned" label in `item-detail-page.tsx`). Left as is for now so the
existing contract check keeps passing until 6a is pasted.

---

## 8. Docs: `docs/features.md`, section 11

Change the row:

```
| Purchase orders with approval workflow (draft, submit, approve or reject by someone else, receive goods against the order in part or in full, cancel; vendor returns to suppliers) | v1 (built) | Purchase, admin |
```

---

## Left for polish

- Show the PO number on the GRN detail page and the movement list (needs the 6a/7 type changes after `gen:api`).
- Vendor return detail page (the API has `GET /inventory/vendor-returns/{id}`; the list doesn't link to it yet).
- Return form: batch picker limited to the first 100 batches; filter batches by the chosen supplier's deliveries.
- Lock supplier and item on the receive-against-PO form (today they are prefilled, and the API rejects any mismatch).
- Print or email a PO to the supplier; approval limits by amount; a dedicated purchase role.
- Audit `changes` on PO edits is a total/line-count summary, not a per-line diff.

---

## Verification

- Backend: `npx prisma validate` ok, `npx prisma generate` ok. `npx vitest run src/modules/inventory`: 2 files, 39 tests passed.
  `npx tsc --noEmit`: the only inventory errors are the expected ones that sections 2 and 3 supply (`inventory.po.*`,
  `inventory.returns.manage`, `inventory_po`, `inventory_return`).
- Frontend: `npx vitest run features/inventory`: all passed. `tsc`: only `contract-check.ts` errors (new schemas) until 6 is pasted and `gen:api` runs.
- `routes.test.ts` "every route is documented" fails for the 11 new routes until 6b is pasted.
- Note: I ran `npx prisma format` once while validating, and it reformatted whitespace in `emergency.prisma`, `icu.prisma`, `ot.prisma`,
  `radiology.prisma` and `pharmacy.prisma`. I couldn't revert those from here, so please check `git diff -w` on those files
  (it should show no change apart from the other sessions' own work) or run `git checkout` on them if their owners haven't edited them.
