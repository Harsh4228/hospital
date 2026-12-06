# Housekeeping module: entries for the shared files

The `housekeeping` module (backend `src/modules/housekeeping`, schema `housekeeping.prisma`, migration
`20261206500000_housekeeping`, frontend `features/housekeeping` and `app/(dashboard)/housekeeping`) is
built but does not edit shared files. Paste the blocks below. Until then backend `tsc` fails only on the
three permission strings and the `BedsBedReleased` event; frontend `contract-check.ts` fails until
`openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:deploy`, `npm run db:seed`, and `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the route imports:

```ts
import { housekeepingRoutes } from './modules/housekeeping/housekeeping.routes.ts';
```

With the event-registration imports:

```ts
import { registerHousekeepingBedReleased } from './modules/housekeeping/index.ts';
```

With the `v1.use(...)` lines:

```ts
  v1.use(housekeepingRoutes);
```

With the other `register...()` calls:

```ts
  registerHousekeepingBedReleased();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'housekeeping.read': { module: 'housekeeping', description: 'View the housekeeping board, cleaning requests and checklists' },
  'housekeeping.request': { module: 'housekeeping', description: 'Ask housekeeping to clean a bed or an area, and cancel the request' },
  'housekeeping.manage': { module: 'housekeeping', description: 'Assign, start, finish and verify cleaning (verifying frees the bed) and edit checklists' },
```

Add to existing roles in `DEFAULT_ROLES`:

- `nurse`: `'housekeeping.read'`, `'housekeeping.request'`
- `front_desk`: `'housekeeping.read'`, `'housekeeping.request'`

New role (after `store`):

```ts
  {
    key: 'housekeeping',
    name: 'Housekeeping',
    description: 'Cleaning requests, checklists and the housekeeping board; frees beds once cleaned.',
    permissions: ['beds.read', 'staff.read', 'housekeeping.read', 'housekeeping.request', 'housekeeping.manage'],
  },
```

(Check `staff.read` is the permission for `GET /staff`; the assign dialog lists staff from it.
`admin` gets everything through `ALL_PERMISSIONS`.)

Note: verifying a bed request calls `bedsService.updateStatus` to set the bed `FREE`. That service
does not check permissions itself, so the housekeeping role does not need `beds.status.update`.

---

## 3. `backend/src/common/events.ts`

```ts
// IPD released a bed (discharge, or the old bed on a transfer); the bed is now CLEANING.
// Housekeeping raises a discharge (terminal) clean request, inside the releasing transaction.
export interface BedsBedReleasedEvent {
  name: 'BedsBedReleased';
  bedId: string;
  admissionId: string;
  patientId: string | null;
  branchId: string;
  hospitalId: string;
}
```

In `DomainEvent`:

```ts
  | BedsBedReleasedEvent
```

The `HousekeepingCleaningDone` event is not needed: `bedsService.updateStatus` is already exported
and housekeeping calls it on verify.

---

## 4. Other modules: `backend/src/modules/beds/beds.service.ts` (beds owner)

Nothing publishes a bed-released event yet. Add `import { publish } from '../../common/events.ts';`
and publish from `release` and `transfer`, right after each
`conditionalUpdateBedStatus(..., 'OCCUPIED', 'CLEANING', tx)`:

In `release`:

```ts
    await publish(
      ctx,
      { name: 'BedsBedReleased', bedId: input.bedId, admissionId: input.admissionId, patientId: input.patientId ?? null, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId },
      tx,
    );
```

In `transfer` (inside `run`):

```ts
      await publish(
        ctx,
        { name: 'BedsBedReleased', bedId: input.fromBedId, admissionId: input.admissionId, patientId: input.patientId, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId },
        tx,
      );
```

`beds.service.test.ts` may need `vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }))`.

Housekeeping uses these already-exported functions: `bedsService.bedsBriefs` (code, ward, status),
`bedsService.updateStatus` (CLEANING -> FREE), `staffService.names`, `usersService.names`.
`bedsBriefs` must return `wardName` and `status` (it does today).

---

## 5. `frontend/shared/config/navigation.ts`

Import `Sparkles` and `ListChecks` from `lucide-react`. Add to the group that holds "Beds" (or a new
group "Housekeeping"):

```ts
      { href: "/housekeeping", label: "Housekeeping", icon: Sparkles, description: "Cleaning requests by area, assign, finish and verify", permission: "housekeeping.read" },
      { href: "/housekeeping/checklists", label: "Cleaning checklists", icon: ListChecks, description: "Items to tick for each type of cleaning", permission: "housekeeping.read" },
```

---

## 6. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Housekeeping
```

Just before `components:`:

```yaml
  /housekeeping/board:
    get:
      tags: [ Housekeeping ]
      summary: Cleaning requests on the board, by area, with counts and turnaround
      description: 'Permission: housekeeping.read. Requests not yet verified or cancelled, grouped by area (ward name for a bed), oldest first. Turnaround is request to verification over the last 7 days.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingBoard' }
  /housekeeping/requests:
    get:
      tags: [ Housekeeping ]
      summary: Cleaning requests
      description: 'Permission: housekeeping.read. Search by area or bed code. active=true lists every request still on the board.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/HousekeepingStatus' } }
        - { name: active, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: cleaningType, in: query, schema: { $ref: '#/components/schemas/HousekeepingCleaningType' } }
        - { name: priority, in: query, schema: { $ref: '#/components/schemas/HousekeepingPriority' } }
        - { name: bedId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ createdAt, -createdAt, priority, -priority, verifiedAt, -verifiedAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/HousekeepingRequest' } }
    post:
      tags: [ Housekeeping ]
      summary: Ask for a bed or an area to be cleaned
      description: |
        Permission: housekeeping.request or housekeeping.manage.
        Give bedId or area, not both. The checklist of the cleaning type is copied onto the request.
        422 ALREADY_REQUESTED (the bed already has a request on the board; details.requestId). 404 when the bed is not found.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ cleaningType ]
              properties:
                bedId: { type: string, format: uuid, nullable: true }
                area: { type: string, nullable: true, maxLength: 120 }
                cleaningType: { $ref: '#/components/schemas/HousekeepingCleaningType' }
                priority: { $ref: '#/components/schemas/HousekeepingPriority' }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Raised
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingRequest' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /housekeeping/requests/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Housekeeping ]
      summary: One cleaning request
      description: 'Permission: housekeeping.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingRequest' }
        '404': { $ref: '#/components/responses/Error' }
  /housekeeping/requests/{id}/assign:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Housekeeping ]
      summary: Assign (or reassign) a request to a staff member
      description: 'Permission: housekeeping.manage. Open or assigned requests only (422 INVALID_STATUS). 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, staffId ]
              properties:
                version: { type: integer }
                staffId: { type: string, format: uuid }
      responses:
        '200':
          description: Assigned
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingRequest' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /housekeeping/requests/{id}/start:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Housekeeping ]
      summary: Start cleaning
      description: 'Permission: housekeeping.manage. Assigned requests only (422 INVALID_STATUS). 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version ]
              properties:
                version: { type: integer }
      responses:
        '200':
          description: Started
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingRequest' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /housekeeping/requests/{id}/done:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Housekeeping ]
      summary: Mark cleaning done, ticking the checklist
      description: 'Permission: housekeeping.manage. In-progress requests only (422 INVALID_STATUS). Every checklist item must be in checked (422 CHECKLIST_INCOMPLETE, details.missing). 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, checked ]
              properties:
                version: { type: integer }
                checked: { type: array, maxItems: 50, items: { type: string } }
                note: { type: string, nullable: true, maxLength: 300 }
      responses:
        '200':
          description: Done
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingRequest' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /housekeeping/requests/{id}/verify:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Housekeeping ]
      summary: Verify a finished cleaning (a bed under cleaning goes back to free)
      description: 'Permission: housekeeping.manage. Done requests only (422 INVALID_STATUS). bedFreed says whether the bed was set free (it is left alone when no longer under cleaning). 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version ]
              properties:
                version: { type: integer }
      responses:
        '200':
          description: Verified
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data:
                    allOf:
                      - $ref: '#/components/schemas/HousekeepingRequest'
                      - type: object
                        required: [ bedFreed ]
                        properties:
                          bedFreed: { type: boolean }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /housekeeping/requests/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Housekeeping ]
      summary: Cancel a request not yet done
      description: 'Permission: housekeeping.request or housekeeping.manage. 422 INVALID_STATUS once done or verified. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, reason ]
              properties:
                version: { type: integer }
                reason: { type: string, minLength: 2, maxLength: 300 }
      responses:
        '200':
          description: Cancelled
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingRequest' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /housekeeping/checklists:
    get:
      tags: [ Housekeeping ]
      summary: The checklist of each cleaning type
      description: 'Permission: housekeeping.read. A type the branch has not set shows the built-in list (isDefault true, version null).'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/HousekeepingChecklist' } }
  /housekeeping/checklists/{type}:
    parameters:
      - { name: type, in: path, required: true, schema: { $ref: '#/components/schemas/HousekeepingCleaningType' } }
    put:
      tags: [ Housekeeping ]
      summary: Set the checklist of a cleaning type
      description: 'Permission: housekeeping.manage. New requests copy it; requests already raised keep theirs. Send the version once the branch has its own list (409 when stale).'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ items ]
              properties:
                version: { type: integer }
                items: { type: array, minItems: 1, maxItems: 30, items: { type: string, maxLength: 200 } }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/HousekeepingChecklist' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (under `components: schemas:`):

```yaml
    HousekeepingCleaningType:
      type: string
      description: DISCHARGE is the terminal clean after a patient leaves the bed.
      enum: [ ROUTINE, DISCHARGE, SPILL, ISOLATION ]
    HousekeepingPriority:
      type: string
      enum: [ ROUTINE, URGENT, EMERGENCY ]
    HousekeepingStatus:
      type: string
      enum: [ OPEN, ASSIGNED, IN_PROGRESS, DONE, VERIFIED, CANCELLED ]
    HousekeepingRequest:
      type: object
      required: [ id, cleaningType, priority, status, bed, area, note, admissionId, checklist, assignedStaff, assignedAt, startedAt, doneAt, doneNote, verifiedAt, verifiedByName, cancelledAt, cancelReason, requestedByName, createdAt, turnaroundMinutes, version ]
      properties:
        id: { type: string, format: uuid }
        cleaningType: { $ref: '#/components/schemas/HousekeepingCleaningType' }
        priority: { $ref: '#/components/schemas/HousekeepingPriority' }
        status: { $ref: '#/components/schemas/HousekeepingStatus' }
        bed:
          type: object
          nullable: true
          required: [ id, code ]
          properties:
            id: { type: string, format: uuid }
            code: { type: string }
        area: { type: string, description: The ward of the bed, or the area typed in }
        note: { type: string, nullable: true }
        admissionId: { type: string, format: uuid, nullable: true, description: Set when raised by a bed release }
        checklist:
          type: array
          items:
            type: object
            required: [ item, done ]
            properties:
              item: { type: string }
              done: { type: boolean }
        assignedStaff:
          type: object
          nullable: true
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        assignedAt: { type: string, format: date-time, nullable: true }
        startedAt: { type: string, format: date-time, nullable: true }
        doneAt: { type: string, format: date-time, nullable: true }
        doneNote: { type: string, nullable: true }
        verifiedAt: { type: string, format: date-time, nullable: true }
        verifiedByName: { type: string, nullable: true }
        cancelledAt: { type: string, format: date-time, nullable: true }
        cancelReason: { type: string, nullable: true }
        requestedByName: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        turnaroundMinutes: { type: integer, nullable: true, description: Minutes from request to verification }
        version: { type: integer }
    HousekeepingBoard:
      type: object
      required: [ areas, counts, turnaround ]
      properties:
        areas:
          type: array
          items:
            type: object
            required: [ area, requests ]
            properties:
              area: { type: string }
              requests:
                type: array
                items:
                  allOf:
                    - $ref: '#/components/schemas/HousekeepingRequest'
                    - type: object
                      required: [ waitingMinutes ]
                      properties:
                        waitingMinutes: { type: integer, description: Minutes since the request was raised }
        counts:
          type: object
          required: [ open, assigned, inProgress, done ]
          properties:
            open: { type: integer }
            assigned: { type: integer }
            inProgress: { type: integer }
            done: { type: integer }
        turnaround:
          type: object
          required: [ verifiedLast7Days, averageMinutes ]
          properties:
            verifiedLast7Days: { type: integer }
            averageMinutes: { type: integer, nullable: true }
    HousekeepingChecklist:
      type: object
      required: [ cleaningType, items, isDefault, version ]
      properties:
        cleaningType: { $ref: '#/components/schemas/HousekeepingCleaningType' }
        items: { type: array, items: { type: string } }
        isDefault: { type: boolean }
        version: { type: integer, nullable: true }
```

---

## 7. `backend/src/modules/settings/id-formats.ts`

Nothing (requests have no human-readable number).

## 8. Env

Nothing.

## 9. Docs: `docs/features.md`

Change the row:

```
| Housekeeping requests and cleaning status | v1 (built) | Housekeeping | Requests for a bed or area (routine, discharge, spill, isolation), assign, start, done with checklist, verify frees the bed; discharge clean raised on bed release; board by area with turnaround |
```

(Keep the table's column count; drop the last cell if the table has three columns.)

---

## Left for polish

- Request detail page (the board and list show everything; actions run from the board).
- Turnaround report by area or by staff member; SLA alerts for requests waiting too long.
- Notifications to the assigned staff member.
- Raising a request from the bed board (a "Request cleaning" button on the beds feature).
- Verify frees the bed after the housekeeping transaction commits (bedsService.updateStatus has no
  `tx` argument). If the bed update fails, the request stays VERIFIED and `bedFreed` is false; the
  desk frees the bed on the bed board. A `tx` parameter on `updateStatus` would make it atomic.

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` passed. `npx tsc --noEmit`: the only
  housekeeping errors are the three missing permission strings (routes) and the missing
  `BedsBedReleased` event (`events/bed-released.ts`). Both go away once sections 2 and 3 are pasted.
  `npx vitest run src/modules/housekeeping`: 9 passed.
- Frontend: `npx tsc --noEmit`: only `features/housekeeping/contract-check.ts` fails (needs section 6
  and `npm run gen:api`). `npx eslint features/housekeeping "app/(dashboard)/housekeeping"`: clean.
  `npx vitest run features/housekeeping`: 4 passed (schema tests; no money or stock screens).
- Until section 4 (beds publishes `BedsBedReleased`) is pasted, discharge cleans are not raised
  automatically. Manual requests, and freeing the bed on verify, work without it.
