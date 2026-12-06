# Portal extras (wave 7): entries for the shared files

Adds to the existing `portal` module: online self-booking and cancelling, records (verified lab
reports, prescriptions, discharge summaries; bills and receipts were already in `/public/portal/me`),
feedback and complaints (read by `crm`), and family links approved by the front desk.

Files: backend `src/modules/portal/` (new `portal-extras.service.ts`, `portal-extras.controller.ts`,
`portal-extras.service.test.ts`; additions to `portal.repository.ts`, `portal.schemas.ts`,
`portal.routes.ts`, `portal.service.ts` (exports `portalSession`, `patientActor`), `index.ts`,
`events/patients-merged.ts`), schema `portal.prisma` (2 models, 3 enums), migration
`20261206540000_portal_extras`. Frontend `features/portal` (new tabs in the patient page, two staff
pages) and routes `app/(dashboard)/portal/family-links`, `app/(dashboard)/portal/feedback`. The
patient pages stay on the existing `/my/[token]` route.

After pasting: `npm run db:seed` (backend), `npm run gen:api` (frontend).

---

## 1. `backend/src/app.ts`

Nothing new: `portalRoutes` and `registerPortalPatientsMerged` are already registered.

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`, after `'portal.links.manage'`:

```ts
  'portal.links.approve': { module: 'portal', description: 'Approve, turn down and switch off family links that let a portal user see a family member\'s records' },
  'portal.feedback.read': { module: 'portal', description: 'Read feedback and complaints patients send from the portal (audited per patient)' },
```

Default roles: add `'portal.links.approve'` to `front_desk`; add `'portal.feedback.read'` to
`management` (and to the crm role when it exists). Admin gets both through `ALL_PERMISSIONS`.

---

## 3. `backend/src/modules/settings/id-formats.ts`, `backend/src/common/events.ts`

Nothing new.

---

## 4. `frontend/shared/config/navigation.ts`

Icon imports (add to the `lucide-react` import if missing): `Users`, `Star`.

In the "Front desk" group items:

```ts
      { href: "/portal/family-links", label: "Family links", icon: Users, description: "Approve portal users seeing a family member's records", permission: "portal.links.approve" },
```

In the "Patient relations" group items:

```ts
      { href: "/portal/feedback", label: "Portal feedback", icon: Star, description: "Ratings and complaints patients sent from the portal", permission: "portal.feedback.read" },
```

---

## 5. Other modules

Nothing needed. Portal uses only what is exported already: `appointmentsService.doctors/slots/book/get/list/changeStatus`,
`labService.listOrders/getOrder`, `opdService.list/get`, `ipdService.listAdmissions/getAdmission`,
`settingsService.listDepartments/getHospitalSummary`, `patientsService.briefs/search`.

Note: cancelling calls `appointmentsService.changeStatus` with a context carrying only
`appointments.book` (the portal checks ownership and the cut-off first). The patient-side reads
also cause the other services' own staff-style audit rows, in addition to the portal's patient row.

### For the crm agent

Exported from `backend/src/modules/portal/index.ts`:

```ts
portalService.listFeedback(
  ctx: AuthedContext,
  query: {
    kind?: 'FEEDBACK' | 'COMPLAINT';
    category?: 'DOCTOR' | 'NURSING' | 'FRONT_DESK' | 'BILLING' | 'CLEANLINESS' | 'FOOD' | 'WAITING_TIME' | 'OTHER';
    patientId?: string;
    maxRating?: number;       // 1-5: rating <= maxRating
    from?: string; to?: string; // YYYY-MM-DD, hospital time zone, inclusive
    page: number; pageSize: number;
  },
): Promise<{
  data: { id: string; patient: { id: string; fullName: string; mrn: string }; sentByPatientId: string; appointmentId: string | null;
          kind: 'FEEDBACK' | 'COMPLAINT'; category: string; rating: number; comment: string | null; createdAt: Date }[];
  meta: { page: number; pageSize: number; total: number };
}>
```

The type `ListFeedbackQuery` is exported from the same index. Reads in `ctx.user.branchId`, audited per patient.

---

## 6. `backend/openapi.yaml`

### Tags

Nothing new (`Portal` exists).

### Paths (just before `components:`)

```yaml
  /portal/family-links:
    get:
      tags: [ Portal ]
      summary: Family link requests
      description: 'Permission: portal.links.approve. Requests from portal users to see a family member''s records, newest first.'
      parameters:
        - { name: status, in: query, schema: { type: string, enum: [ REQUESTED, APPROVED, REJECTED, REVOKED ] } }
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data, meta ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/PortalFamilyLink' } }
                  meta: { $ref: '#/components/schemas/PageMeta' }

  /portal/family-links/{id}/approve:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Portal ]
      summary: Approve a family link
      description: 'Permission: portal.links.approve. Only a REQUESTED link (422 INVALID_STATUS_CHANGE); 409 STALE_RECORD on an old version. Audited for the family member.'
      parameters:
        - $ref: "#/components/parameters/idempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/PortalFamilyLinkDecision' }
      responses:
        '200':
          description: Approved
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalFamilyLink' } } }

  /portal/family-links/{id}/reject:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Portal ]
      summary: Turn down a family link
      description: 'Permission: portal.links.approve. Only a REQUESTED link.'
      parameters:
        - $ref: "#/components/parameters/idempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/PortalFamilyLinkDecision' }
      responses:
        '200':
          description: Turned down
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalFamilyLink' } } }

  /portal/family-links/{id}/revoke:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Portal ]
      summary: Switch off a family link
      description: 'Permission: portal.links.approve. Only an APPROVED link; the family member''s records stop showing at once.'
      parameters:
        - $ref: "#/components/parameters/idempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/PortalFamilyLinkDecision' }
      responses:
        '200':
          description: Switched off
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalFamilyLink' } } }

  /portal/feedback:
    get:
      tags: [ Portal ]
      summary: Patient feedback and complaints
      description: 'Permission: portal.feedback.read. Newest first. Audited per patient shown.'
      parameters:
        - { name: kind, in: query, schema: { type: string, enum: [ FEEDBACK, COMPLAINT ] } }
        - { name: category, in: query, schema: { type: string, enum: [ DOCTOR, NURSING, FRONT_DESK, BILLING, CLEANLINESS, FOOD, WAITING_TIME, OTHER ] } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: maxRating, in: query, schema: { type: integer, minimum: 1, maximum: 5 } }
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data, meta ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/PortalFeedback' } }
                  meta: { $ref: '#/components/schemas/PageMeta' }

  /public/portal/departments:
    get:
      tags: [ Portal ]
      summary: Departments to book in (patient)
      description: 'Public, with the hs_portal cookie (401 PORTAL_SESSION_ENDED without it). Active clinical departments.'
      security: []
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalDepartment' } } } }

  /public/portal/doctors:
    get:
      tags: [ Portal ]
      summary: Doctors working on a day (patient)
      description: 'Public, with the hs_portal cookie. Doctors with sessions that day, optionally in one department.'
      security: []
      parameters:
        - { name: date, in: query, required: true, schema: { type: string, format: date } }
        - { name: departmentId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalDoctor' } } } }

  /public/portal/slots:
    get:
      tags: [ Portal ]
      summary: A doctor's slots on a day (patient)
      description: 'Public, with the hs_portal cookie. Same slot rules as the desk: available is false for a taken or past slot, or when the doctor is on leave.'
      security: []
      parameters:
        - { name: doctorId, in: query, required: true, schema: { type: string, format: uuid } }
        - { name: date, in: query, required: true, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalSlots' } } }

  /public/portal/bookings:
    get:
      tags: [ Portal ]
      summary: Coming appointments (patient)
      description: 'Public, with the hs_portal cookie. ?patientId= for an approved family member (403 NOT_YOUR_RECORD otherwise). Audited as a read of the patient''s record.'
      security: []
      parameters:
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalBooking' } } } }
    post:
      tags: [ Portal ]
      summary: Book an appointment (patient)
      description: 'Public, with the hs_portal cookie. A scheduled, in-person visit through the ONLINE channel, up to 60 days ahead (422 TOO_FAR_AHEAD). Same slot rules as the desk (SLOT_TAKEN, SLOT_IN_PAST, NOT_A_SLOT, DOCTOR_ON_LEAVE, ALREADY_BOOKED). Audited.'
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ doctorId, date, time ]
              properties:
                patientId: { type: string, format: uuid, description: An approved family member; left out for the patient themself }
                doctorId: { type: string, format: uuid }
                date: { type: string, format: date }
                time: { type: string, pattern: '^([01]\d|2[0-3]):[0-5]\d$' }
                reason: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Booked
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalBooking' } } }
        '400': { $ref: '#/components/responses/ValidationError' }

  /public/portal/bookings/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Portal ]
      summary: Cancel an appointment (patient)
      description: 'Public, with the hs_portal cookie. Only the patient''s own (or an approved family member''s) BOOKED appointment, up to 2 hours before it starts (422 TOO_LATE_TO_CANCEL, CANNOT_CANCEL). Audited.'
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ reason ]
              properties:
                patientId: { type: string, format: uuid }
                reason: { type: string, minLength: 3, maxLength: 300 }
      responses:
        '200':
          description: Cancelled
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalBooking' } } }

  /public/portal/lab-reports:
    get:
      tags: [ Portal ]
      summary: Lab reports (patient)
      description: 'Public, with the hs_portal cookie. Verified reports only, newest first. ?patientId= for an approved family member. Audited.'
      security: []
      parameters:
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalLabReportSummary' } } } }

  /public/portal/lab-reports/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Portal ]
      summary: One lab report (patient)
      description: 'Public, with the hs_portal cookie. 404 unless verified and the patient''s own (or an approved family member''s). Audited.'
      security: []
      parameters:
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalLabReport' } } }

  /public/portal/prescriptions:
    get:
      tags: [ Portal ]
      summary: Prescriptions (patient)
      description: 'Public, with the hs_portal cookie. The last 10 finished OPD visits with medicines and advice. ?patientId= for an approved family member. Audited.'
      security: []
      parameters:
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalPrescription' } } } }

  /public/portal/discharge-summaries:
    get:
      tags: [ Portal ]
      summary: Discharge summaries (patient)
      description: 'Public, with the hs_portal cookie. Signed summaries of the last 10 discharges. ?patientId= for an approved family member. Audited.'
      security: []
      parameters:
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalDischargeSummary' } } } }

  /public/portal/feedback:
    post:
      tags: [ Portal ]
      summary: Send feedback or a complaint (patient)
      description: 'Public, with the hs_portal cookie. Rating 1 to 5, a category and a comment, optionally about one of the patient''s visits (422 INVALID_VISIT). Read by staff with portal.feedback.read and by crm.'
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ kind, category, rating ]
              properties:
                patientId: { type: string, format: uuid }
                appointmentId: { type: string, format: uuid, nullable: true }
                kind: { type: string, enum: [ FEEDBACK, COMPLAINT ] }
                category: { type: string, enum: [ DOCTOR, NURSING, FRONT_DESK, BILLING, CLEANLINESS, FOOD, WAITING_TIME, OTHER ] }
                rating: { type: integer, minimum: 1, maximum: 5 }
                comment: { type: string, nullable: true, maxLength: 2000 }
      responses:
        '201':
          description: Sent
          content:
            application/json:
              schema:
                type: object
                properties:
                  data:
                    type: object
                    properties:
                      id: { type: string, format: uuid }
                      kind: { type: string, enum: [ FEEDBACK, COMPLAINT ] }
                      category: { type: string }
                      rating: { type: integer }
                      createdAt: { type: string, format: date-time }
        '400': { $ref: '#/components/responses/ValidationError' }

  /public/portal/family:
    get:
      tags: [ Portal ]
      summary: Linked family members (patient)
      description: 'Public, with the hs_portal cookie. Family members this portal user asked to see, with whether the front desk approved.'
      security: []
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, properties: { data: { type: array, items: { $ref: '#/components/schemas/PortalFamilyMember' } } } }
    post:
      tags: [ Portal ]
      summary: Ask to link a family member (patient)
      description: 'Public, with the hs_portal cookie. By the family member''s MRN and date of birth (422 FAMILY_NOT_FOUND, FAMILY_IS_SELF). Nothing is visible until the front desk approves. Asking again for a pending or approved link returns it.'
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ mrn, dateOfBirth, relation ]
              properties:
                mrn: { type: string, minLength: 3, maxLength: 40 }
                dateOfBirth: { type: string, format: date }
                relation: { type: string, minLength: 2, maxLength: 60 }
      responses:
        '201':
          description: Asked
          content:
            application/json:
              schema: { type: object, properties: { data: { $ref: '#/components/schemas/PortalFamilyMember' } } }
        '400': { $ref: '#/components/responses/ValidationError' }
```

If `#/components/schemas/PageMeta` does not exist, use the meta shape the other list endpoints use
(`{ page, pageSize, total }`).

### Schemas (end of the file, under `components.schemas`)

```yaml
    PortalPatientRef:
      type: object
      required: [ id, fullName, mrn ]
      properties:
        id: { type: string, format: uuid }
        fullName: { type: string }
        mrn: { type: string }

    PortalFamilyLink:
      type: object
      required: [ id, account, member, relation, status, requestedAt, decidedAt, decisionNote, version ]
      properties:
        id: { type: string, format: uuid }
        account: { $ref: '#/components/schemas/PortalPatientRef' }
        member: { $ref: '#/components/schemas/PortalPatientRef' }
        relation: { type: string }
        status: { type: string, enum: [ REQUESTED, APPROVED, REJECTED, REVOKED ] }
        requestedAt: { type: string, format: date-time }
        decidedAt: { type: string, format: date-time, nullable: true }
        decisionNote: { type: string, nullable: true }
        version: { type: integer }

    PortalFamilyLinkDecision:
      type: object
      required: [ version ]
      properties:
        version: { type: integer }
        note: { type: string, nullable: true, maxLength: 300 }

    PortalFamilyMember:
      type: object
      required: [ id, member, relation, status, requestedAt ]
      properties:
        id: { type: string, format: uuid }
        member: { $ref: '#/components/schemas/PortalPatientRef' }
        relation: { type: string }
        status: { type: string, enum: [ REQUESTED, APPROVED, REJECTED, REVOKED ] }
        requestedAt: { type: string, format: date-time }

    PortalFeedback:
      type: object
      required: [ id, patient, sentByPatientId, appointmentId, kind, category, rating, comment, createdAt ]
      properties:
        id: { type: string, format: uuid }
        patient: { $ref: '#/components/schemas/PortalPatientRef' }
        sentByPatientId: { type: string, format: uuid }
        appointmentId: { type: string, format: uuid, nullable: true }
        kind: { type: string, enum: [ FEEDBACK, COMPLAINT ] }
        category: { type: string, enum: [ DOCTOR, NURSING, FRONT_DESK, BILLING, CLEANLINESS, FOOD, WAITING_TIME, OTHER ] }
        rating: { type: integer, minimum: 1, maximum: 5 }
        comment: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }

    PortalDepartment:
      type: object
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }

    PortalDoctor:
      type: object
      required: [ id, fullName, specialty, department, onLeave, freeSlots ]
      properties:
        id: { type: string, format: uuid }
        fullName: { type: string }
        specialty: { type: string, nullable: true }
        department:
          type: object
          nullable: true
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        onLeave: { type: boolean }
        freeSlots: { type: integer }

    PortalSlots:
      type: object
      required: [ date, doctor, slots ]
      properties:
        date: { type: string, format: date }
        doctor:
          type: object
          properties:
            id: { type: string, format: uuid }
            fullName: { type: string }
        slots:
          type: array
          items:
            type: object
            required: [ time, available ]
            properties:
              time: { type: string }
              available: { type: boolean }

    PortalBooking:
      type: object
      required: [ id, date, time, doctorName, tokenNumber, status, canCancel ]
      properties:
        id: { type: string, format: uuid }
        date: { type: string, format: date }
        time: { type: string, nullable: true }
        doctorName: { type: string, nullable: true }
        tokenNumber: { type: integer }
        status: { type: string, enum: [ BOOKED, CHECKED_IN, IN_CONSULTATION, COMPLETED, NO_SHOW, CANCELLED ] }
        canCancel: { type: boolean }

    PortalLabReportSummary:
      type: object
      required: [ id, orderNumber, verifiedAt, doctorName, testCount, hasAbnormal ]
      properties:
        id: { type: string, format: uuid }
        orderNumber: { type: string }
        verifiedAt: { type: string, format: date-time, nullable: true }
        doctorName: { type: string, nullable: true }
        testCount: { type: integer }
        hasAbnormal: { type: boolean }

    PortalLabReport:
      type: object
      required: [ id, orderNumber, verifiedAt, doctorName, tests ]
      properties:
        id: { type: string, format: uuid }
        orderNumber: { type: string }
        verifiedAt: { type: string, format: date-time, nullable: true }
        doctorName: { type: string, nullable: true }
        tests:
          type: array
          items:
            type: object
            required: [ name, results ]
            properties:
              name: { type: string }
              results:
                type: array
                items:
                  type: object
                  required: [ name, value, unit, referenceRange, flag ]
                  properties:
                    name: { type: string }
                    value: { type: string }
                    unit: { type: string, nullable: true }
                    referenceRange: { type: string, nullable: true }
                    flag: { type: string, nullable: true, enum: [ NORMAL, L, H, LL, HH, null ] }

    PortalPrescription:
      type: object
      required: [ visitId, visitNumber, date, doctorName, diagnosis, advice, followUpDate, medicines ]
      properties:
        visitId: { type: string, format: uuid }
        visitNumber: { type: string }
        date: { type: string, format: date-time }
        doctorName: { type: string, nullable: true }
        diagnosis: { type: string, nullable: true }
        advice: { type: string, nullable: true }
        followUpDate: { type: string, format: date, nullable: true }
        medicines:
          type: array
          items:
            type: object
            required: [ medicine, dose, frequency, duration, instructions ]
            properties:
              medicine: { type: string }
              dose: { type: string }
              frequency: { type: string }
              duration: { type: string }
              instructions: { type: string, nullable: true }

    PortalDischargeSummary:
      type: object
      required: [ admissionNumber, admittedAt, dischargedAt, doctorName, departmentName, finalDiagnosis, treatmentGiven, conditionAtDischarge, followUpAdvice, medicinesAdvice, signedByName, signedAt ]
      properties:
        admissionNumber: { type: string }
        admittedAt: { type: string, format: date-time }
        dischargedAt: { type: string, format: date-time, nullable: true }
        doctorName: { type: string }
        departmentName: { type: string, nullable: true }
        finalDiagnosis: { type: string }
        treatmentGiven: { type: string }
        conditionAtDischarge: { type: string }
        followUpAdvice: { type: string, nullable: true }
        medicinesAdvice: { type: string, nullable: true }
        signedByName: { type: string }
        signedAt: { type: string, format: date-time }
```

---

## 7. `docs/features.md`, section 14

Replace the rows:

```md
| Patient portal: book visits online (department, doctor, free slot; cancel up to 2 hours before), view verified lab reports, prescriptions, bills and receipts, discharge summaries; family members after front desk approval | v1 (built, on the shared link; pay online later) | Patients, front desk |
| Feedback and complaint collection (rating 1-5, category, comment, optional visit; read by staff and crm) | v1 (built) | Patients, admin |
```

---

## 8. Env

Nothing new. The cut-off (2 hours) and booking horizon (60 days) are constants in
`portal-extras.service.ts`.

---

## Left for polish

- Pay online; printable or PDF lab report and discharge summary.
- Feedback screen filters beyond kind (category, rating, dates are in the API, not the UI).
- Rate limit on the patient-side booking and feedback endpoints (today only `verify` is limited).
- A family link is portal-account to patient; when two patients are merged, family links are not repointed (feedback is).
- Frontend screen tests for booking and family approval (schema tests only, per the speed request).

---

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` passed. `npx tsc --noEmit`: only errors in portal are the two missing permission strings (`portal.links.approve`, `portal.feedback.read`) in `portal.routes.ts`, fixed by section 2. `npx vitest run src/modules/portal`: 16 passed (2 files). `routes.test.ts` will fail on the new routes until sections 2 and 6 are pasted.
- Frontend: `npx tsc --noEmit`: only `contract-check.ts` errors (new schemas not yet in `openapi.d.ts`; run `npm run gen:api` after pasting section 6). `npx eslint features/portal "app/(dashboard)/portal"`: clean. `npx vitest run features/portal`: 8 passed.
