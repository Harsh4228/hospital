# Ambulance module: entries for the shared files

The `ambulance` module (backend `src/modules/ambulance`, schema `ambulance.prisma`, migration
`20261206520000_ambulance`, frontend `features/ambulance` and `app/(dashboard)/ambulance`) is built,
but it does not edit the shared files. Paste the blocks below into them. Until you do, backend
`npm run typecheck` fails only on the missing permission strings, the `ambulance_trip` ID key and the
`AmbulanceTripCompleted` event type. In frontend, `contract-check.ts` fails until `openapi.yaml` has
the schemas and `npm run gen:api` has been run.

After pasting, run `npm run db:seed` (it syncs permissions and roles), then `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { ambulanceRoutes } from './modules/ambulance/ambulance.routes.ts';
```

With the other event registrations' imports:

```ts
import { registerAmbulancePatientsMerged } from './modules/ambulance/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(ambulanceRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerAmbulancePatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'ambulance.read': { module: 'ambulance', description: 'View the ambulance dispatch board, trips, vehicles and crew (patient-linked reads are audited)' },
  'ambulance.manage': { module: 'ambulance', description: 'Book ambulance trips, dispatch a vehicle and crew, record pickup, completion, cancellation and location' },
  'ambulance.fleet.manage': { module: 'ambulance', description: 'Add and edit ambulance vehicles (fitness, insurance, maintenance) and crew' },
```

Default roles (`DEFAULT_ROLES`). Add to the existing role:

- `front_desk`: `'ambulance.read'`, `'ambulance.manage'`

Add a new role after `front_desk`:

```ts
  {
    key: 'ambulance_dispatch',
    name: 'Ambulance dispatch',
    description: 'Book and dispatch ambulances, track trips, keep the fleet and crew list.',
    permissions: ['settings.read', 'patients.read', 'staff.read', 'ambulance.read', 'ambulance.manage', 'ambulance.fleet.manage'],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`. `management` may want `'ambulance.read'`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  ambulance_trip: { label: 'Ambulance trip', prefix: 'AMB', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

The interface:

```ts
// An ambulance trip for a registered patient was completed with a charge. Billing adds the charge
// (paise) to the patient's bill, inside the completion transaction. serviceId is the settings
// service (ambulance tariff) it was priced from, or null when the charge was typed in.
export interface AmbulanceTripCompletedEvent {
  name: 'AmbulanceTripCompleted';
  tripId: string;
  tripNumber: string;
  tripType: 'EMERGENCY_PICKUP' | 'INTER_FACILITY' | 'DISCHARGE_DROP';
  patientId: string;
  serviceId: string | null;
  chargeMinor: number;
  branchId: string;
  hospitalId: string;
}
```

And in `DomainEvent`:

```ts
  | AmbulanceTripCompletedEvent
```

### Charge on completion: still open (needs the billing owner)

The ambulance module only publishes the event, and only when a patient is linked and the charge is
above 0. As with `BloodbankUnitIssued`, billing has no general "add one charge to this patient's bill"
API yet. The billing owner should add `billing/events/ambulance-trip-completed.ts`: add a line for
`chargeMinor` (category `OTHER`, or the service's category when `serviceId` is set) to the patient's
open IPD running bill, or else create a draft OPD-source bill with that one line.

---

## 5. `frontend/shared/config/navigation.ts`

Import `Ambulance` and `Truck` from `lucide-react`. Add these items to the "Front desk" group:

```ts
      { href: "/ambulance", label: "Ambulance board", icon: Ambulance, description: "Active trips, dispatch and which ambulances are free", permission: "ambulance.read" },
      { href: "/ambulance/trips", label: "Ambulance trips", icon: ClipboardList, description: "Every trip booked, with its timeline and charge", permission: "ambulance.read" },
      { href: "/ambulance/fleet", label: "Ambulance fleet", icon: Truck, description: "Vehicles, fitness and insurance expiry, drivers and crew", permission: "ambulance.read" },
```

(`ClipboardList` is already imported.)

---

## 6. `backend/openapi.yaml`

At the end of the `tags:` list:

```yaml
  - name: Ambulance
```

Just before `components:` (at the end of `paths:`):

```yaml
  /ambulance/board:
    get:
      tags: [ Ambulance ]
      summary: Dispatch board, with active trips and vehicle availability
      description: 'Permission: ambulance.read. Active trips are requested, dispatched or patient picked up (newest first, at most 100). Vehicles are the active fleet.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceBoard' }
  /ambulance/vehicles:
    get:
      tags: [ Ambulance ]
      summary: Ambulance vehicles
      description: 'Permission: ambulance.read. Search by registration number.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { type: string, enum: [ AVAILABLE, ON_TRIP, MAINTENANCE ] } }
        - { name: isActive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ registrationNo, -registrationNo, vehicleType, -vehicleType, status, -status ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/AmbulanceVehicle' } }
    post:
      tags: [ Ambulance ]
      summary: Add a vehicle to the fleet
      description: |
        Permission: ambulance.fleet.manage.
        422 DUPLICATE_VEHICLE (same registration number in this branch).
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AmbulanceVehicleInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceVehicle' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/vehicles/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Ambulance ]
      summary: Edit a vehicle, or put it into or out of maintenance
      description: 'Permission: ambulance.fleet.manage. A vehicle on a trip stays ON_TRIP until the trip ends (422 VEHICLE_ON_TRIP when it would be deactivated). 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/AmbulanceVehicleInput'
                - type: object
                  required: [ version, status, isActive ]
                  properties:
                    version: { type: integer }
                    status: { type: string, enum: [ AVAILABLE, MAINTENANCE ] }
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
                  data: { $ref: '#/components/schemas/AmbulanceVehicle' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/crew:
    get:
      tags: [ Ambulance ]
      summary: Drivers and crew
      description: 'Permission: ambulance.read. Search by name or phone digits.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: role, in: query, schema: { type: string, enum: [ DRIVER, PARAMEDIC, NURSE, OTHER ] } }
        - { name: isActive, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ fullName, -fullName, role, -role ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/AmbulanceCrew' } }
    post:
      tags: [ Ambulance ]
      summary: Add a crew member (a staff member, or a name and phone)
      description: |
        Permission: ambulance.fleet.manage.
        With staffId the name comes from the staff record. 422 INVALID_STAFF, DUPLICATE_CREW.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ phone ]
              properties:
                staffId: { type: string, format: uuid, nullable: true }
                fullName: { type: string, nullable: true, maxLength: 120, description: Required without staffId }
                phone: { type: string, description: Indian mobile or landline with STD code }
                role: { type: string, enum: [ DRIVER, PARAMEDIC, NURSE, OTHER ], default: DRIVER }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceCrew' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/crew/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Ambulance ]
      summary: Edit a crew member
      description: 'Permission: ambulance.fleet.manage. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, fullName, phone, role, isActive ]
              properties:
                version: { type: integer }
                fullName: { type: string, minLength: 2, maxLength: 120 }
                phone: { type: string }
                role: { type: string, enum: [ DRIVER, PARAMEDIC, NURSE, OTHER ] }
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
                  data: { $ref: '#/components/schemas/AmbulanceCrew' }
        '409': { $ref: '#/components/responses/Error' }
  /ambulance/trips:
    get:
      tags: [ Ambulance ]
      summary: Ambulance trips, newest first
      description: 'Permission: ambulance.read. Search by trip number, caller, patient name or MRN. active=true lists requested, dispatched and picked-up trips. Filtering by patientId is audited as a read of that patient.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/AmbulanceTripStatus' } }
        - { name: active, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ requestedAt, -requestedAt, tripNumber, -tripNumber ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/AmbulanceTrip' } }
    post:
      tags: [ Ambulance ]
      summary: Book an ambulance trip
      description: |
        Permission: ambulance.manage.
        Numbered from the ambulance_trip sequence (AMB). The charge (paise) comes from serviceId (an
        ambulance tariff in settings) when given, else from chargeMinor, else 0.
        422 PATIENT_REQUIRED (transfers and discharge drops need a patient or a name), INVALID_SERVICE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AmbulanceTripInput' }
      responses:
        '201':
          description: Booked
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/trips/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Ambulance ]
      summary: One trip, with its timeline
      description: 'Permission: ambulance.read. Audited as a read of the patient when one is linked.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '404': { $ref: '#/components/responses/Error' }
  /ambulance/trips/{id}/dispatch:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Ambulance ]
      summary: Dispatch a vehicle and crew (the vehicle goes ON_TRIP)
      description: |
        Permission: ambulance.manage.
        odometerStartKm defaults to the vehicle's last reading. 409 when the version is stale.
        422 INVALID_TRIP_STATUS, VEHICLE_NOT_AVAILABLE, CREW_INACTIVE, CREW_ON_TRIP, SAME_CREW.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, vehicleId, driverId ]
              properties:
                version: { type: integer }
                vehicleId: { type: string, format: uuid }
                driverId: { type: string, format: uuid }
                attendantId: { type: string, format: uuid, nullable: true }
                odometerStartKm: { type: integer, minimum: 0, nullable: true }
      responses:
        '200':
          description: Dispatched
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/trips/{id}/pickup:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Ambulance ]
      summary: Record that the patient was picked up
      description: 'Permission: ambulance.manage. Only a dispatched trip. 409 stale version, 422 INVALID_TRIP_STATUS.'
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
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/trips/{id}/complete:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Ambulance ]
      summary: Complete a trip (the vehicle is AVAILABLE again)
      description: |
        Permission: ambulance.manage.
        Stores the end odometer on the trip and the vehicle. With a linked patient and a charge, publishes
        AmbulanceTripCompleted so billing adds the charge. 409 stale version, 422 INVALID_TRIP_STATUS, INVALID_ODOMETER.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, odometerEndKm ]
              properties:
                version: { type: integer }
                odometerEndKm: { type: integer, minimum: 0 }
      responses:
        '200':
          description: Completed
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/trips/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Ambulance ]
      summary: Cancel a trip with a reason (a dispatched vehicle is freed)
      description: 'Permission: ambulance.manage. Not after completion. 409 stale version, 422 INVALID_TRIP_STATUS.'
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
          description: Cancelled
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /ambulance/trips/{id}/location:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Ambulance ]
      summary: Update the last known location of a trip on the road (typed by the dispatcher)
      description: 'Permission: ambulance.manage. Dispatched or picked-up trips only. 409 stale version, 422 INVALID_TRIP_STATUS.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, location ]
              properties:
                version: { type: integer }
                location: { type: string, minLength: 2, maxLength: 300 }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AmbulanceTrip' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (at the end of `components: schemas:`):

```yaml
    AmbulanceTripStatus:
      type: string
      enum: [ REQUESTED, DISPATCHED, PATIENT_PICKED, COMPLETED, CANCELLED ]

    AmbulanceVehicleInput:
      type: object
      required: [ registrationNo, vehicleType ]
      properties:
        registrationNo: { type: string, description: 'Stored upper case without spaces or dashes, e.g. KA01AB1234' }
        vehicleType: { type: string, enum: [ BLS, ALS, TRANSPORT ] }
        fitnessExpiresOn: { type: string, format: date, nullable: true }
        insuranceExpiresOn: { type: string, format: date, nullable: true }
        note: { type: string, nullable: true, maxLength: 300 }

    AmbulanceVehicle:
      type: object
      required: [ id, registrationNo, vehicleType, status, fitnessExpiresOn, insuranceExpiresOn, odometerKm, note, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        registrationNo: { type: string }
        vehicleType: { type: string, enum: [ BLS, ALS, TRANSPORT ] }
        status: { type: string, enum: [ AVAILABLE, ON_TRIP, MAINTENANCE ] }
        fitnessExpiresOn: { type: string, format: date, nullable: true }
        insuranceExpiresOn: { type: string, format: date, nullable: true }
        odometerKm: { type: integer, nullable: true }
        note: { type: string, nullable: true }
        isActive: { type: boolean }
        version: { type: integer }

    AmbulanceCrew:
      type: object
      required: [ id, staffId, fullName, phone, role, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        staffId: { type: string, format: uuid, nullable: true }
        fullName: { type: string }
        phone: { type: string }
        role: { type: string, enum: [ DRIVER, PARAMEDIC, NURSE, OTHER ] }
        isActive: { type: boolean }
        version: { type: integer }

    AmbulanceTripInput:
      type: object
      required: [ tripType, callerName, callerPhone, pickupAddress ]
      properties:
        tripType: { type: string, enum: [ EMERGENCY_PICKUP, INTER_FACILITY, DISCHARGE_DROP ] }
        callerName: { type: string, minLength: 2, maxLength: 120 }
        callerPhone: { type: string }
        pickupAddress: { type: string, minLength: 3, maxLength: 500 }
        dropToHospital: { type: boolean, default: true }
        dropAddress: { type: string, nullable: true, maxLength: 500, description: Required when dropToHospital is false }
        patientId: { type: string, format: uuid, nullable: true }
        patientName: { type: string, nullable: true, maxLength: 120, description: For a patient not registered yet }
        serviceId: { type: string, format: uuid, nullable: true, description: An ambulance tariff (settings service); its price wins over chargeMinor }
        chargeMinor: { type: integer, minimum: 0, nullable: true, description: Paise }
        note: { type: string, nullable: true, maxLength: 500 }

    AmbulanceCrewRef:
      type: object
      nullable: true
      required: [ id, fullName, phone ]
      properties:
        id: { type: string, format: uuid }
        fullName: { type: string }
        phone: { type: string }

    AmbulanceTrip:
      type: object
      required: [ id, tripNumber, tripType, status, callerName, callerPhone, pickupAddress, dropToHospital, dropAddress, patient, patientName, serviceId, chargeMinor, vehicle, driver, attendant, requestedAt, dispatchedAt, pickedAt, completedAt, cancelledAt, cancelReason, odometerStartKm, odometerEndKm, distanceKm, lastKnownLocation, locationUpdatedAt, note, version ]
      properties:
        id: { type: string, format: uuid }
        tripNumber: { type: string, example: AMB-2026-000123 }
        tripType: { type: string, enum: [ EMERGENCY_PICKUP, INTER_FACILITY, DISCHARGE_DROP ] }
        status: { $ref: '#/components/schemas/AmbulanceTripStatus' }
        callerName: { type: string }
        callerPhone: { type: string }
        pickupAddress: { type: string }
        dropToHospital: { type: boolean }
        dropAddress: { type: string, nullable: true }
        patient:
          type: object
          nullable: true
          required: [ id, mrn, fullName ]
          properties:
            id: { type: string, format: uuid }
            mrn: { type: string }
            fullName: { type: string }
        patientName: { type: string, nullable: true }
        serviceId: { type: string, format: uuid, nullable: true }
        chargeMinor: { type: integer, description: Paise }
        vehicle:
          type: object
          nullable: true
          required: [ id, registrationNo, vehicleType ]
          properties:
            id: { type: string, format: uuid }
            registrationNo: { type: string }
            vehicleType: { type: string, enum: [ BLS, ALS, TRANSPORT ] }
        driver: { $ref: '#/components/schemas/AmbulanceCrewRef' }
        attendant: { $ref: '#/components/schemas/AmbulanceCrewRef' }
        requestedAt: { type: string, format: date-time }
        dispatchedAt: { type: string, format: date-time, nullable: true }
        pickedAt: { type: string, format: date-time, nullable: true }
        completedAt: { type: string, format: date-time, nullable: true }
        cancelledAt: { type: string, format: date-time, nullable: true }
        cancelReason: { type: string, nullable: true }
        odometerStartKm: { type: integer, nullable: true }
        odometerEndKm: { type: integer, nullable: true }
        distanceKm: { type: integer, nullable: true }
        lastKnownLocation: { type: string, nullable: true }
        locationUpdatedAt: { type: string, format: date-time, nullable: true }
        note: { type: string, nullable: true }
        version: { type: integer }

    AmbulanceBoard:
      type: object
      required: [ vehicles, counts, activeTrips ]
      properties:
        vehicles: { type: array, items: { $ref: '#/components/schemas/AmbulanceVehicle' } }
        counts:
          type: object
          required: [ available, onTrip, maintenance ]
          properties:
            available: { type: integer }
            onTrip: { type: integer }
            maintenance: { type: integer }
        activeTrips: { type: array, items: { $ref: '#/components/schemas/AmbulanceTrip' } }
```

---

## 7. Other modules

Nothing new needed. The module uses `patientsService.brief/briefs/search`, `staffService.names` and
`settingsService.nextId/pricedServices`, which are already exported. The billing handler for
`AmbulanceTripCompleted` is left to the billing owner (see section 4).

---

## 8. Docs

`docs/features.md`, change the row:

```
| Ambulance booking and tracking | Built (v1): fleet and crew, trip booking, dispatch, pickup, completion with odometer, cancel; dispatch board; dispatcher-typed last known location (no GPS); AmbulanceTripCompleted event for billing | Front desk |
```

Future GPS (note only, no code): live tracking would come from an outside GPS or telematics service
pushing positions into `lastKnownLocation` and `locationUpdatedAt` (or a new position table), behind
an env switch that starts off (decision 0021). Until then the dispatcher types the location from the
crew's calls.

No env switch is added in v1.

---

## 9. Left for polish

- A screen to edit crew members (the API `PATCH /ambulance/crew/{id}` exists).
- Choosing an ambulance tariff (settings service) in the booking form. The API accepts `serviceId`;
  the form takes only a charge typed by hand.
- Warnings on the board for fitness or insurance that has expired or is near expiry. The dates are
  stored and shown, but nothing flags them yet.
- A print or receipt view of a trip.

---

## 10. Verification

Ran: backend `npx prisma validate` (valid), `npx prisma generate` (ok), `npx tsc --noEmit` (no
ambulance errors besides the expected ones below), `npx vitest run src/modules/ambulance` (13 passed).
Frontend `npx tsc --noEmit` (only contract-check errors), `npx eslint` on the feature and routes (clean),
`npx vitest run features/ambulance` (8 passed). The trip detail route types its `params` by hand, since
`PageProps<"/ambulance/trips/[id]">` exists only after the next `next dev`/typegen run. Expected errors until the snippets are pasted: in backend tsc, the
`'ambulance.*'` permission strings, the `'ambulance_trip'` ID key and the `'AmbulanceTripCompleted'`
event name. In frontend tsc, `features/ambulance/contract-check.ts` (until `gen:api` runs).
