# HR module: entries for the shared files

The `hr` module (backend `src/modules/hr`, schema `hr.prisma`, migration `20261206480000_hr`,
frontend `features/hr` and `app/(dashboard)/hr`) is built, but it does not edit the shared files.
Paste the blocks below. Until you do, backend `tsc` fails only on the missing `hr.*` permission
strings and the `hr_payroll_run` ID key. Frontend `contract-check.ts` fails until `openapi.yaml`
has the schemas and `npm run gen:api` has been run.

After pasting: `npm run db:deploy`, `npm run db:seed` (permissions, roles, ID format), then `npm run gen:api` in frontend.

Staff are read through `staffService.names` and `staffService.list({ userId })`, which are already exported.
No other module needs changing. There are no events and no env switches.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { hrRoutes } from './modules/hr/hr.routes.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(hrRoutes);
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'hr.read': { module: 'hr', description: 'View shifts, the duty roster, attendance, leave applications and staff credentials' },
  'hr.roster.manage': { module: 'hr', description: 'Define shifts and plan the weekly duty roster' },
  'hr.attendance.manage': { module: 'hr', description: 'Mark check-in and check-out for any staff member, and record licences and registrations' },
  'hr.attendance.self': { module: 'hr', description: 'Check yourself in and out, and see your own attendance' },
  'hr.leave.apply': { module: 'hr', description: 'Apply for and cancel your own leave, and see your leave balance' },
  'hr.leave.approve': { module: 'hr', description: 'Approve or reject leave (not your own), apply on behalf of staff, and set leave types' },
  'hr.payroll.read': { module: 'hr', description: 'View salary structures, payroll runs and payslips (sensitive)' },
  'hr.payroll.manage': { module: 'hr', description: 'Set salary structures, run, recompute and finalise monthly payroll' },
```

Default role bundles (`DEFAULT_ROLES`): add `'hr.leave.apply'` and `'hr.attendance.self'` to every staff
role: `doctor`, `nurse`, `front_desk`, `billing`, `pharmacist`, `lab`, `blood_bank`, `store`, `management`,
and any staff role added by other wave-6 snippets. Also add `'hr.read'` to `management`.

New role (after `management`):

```ts
  {
    key: 'hr',
    name: 'HR',
    description: 'Duty roster, attendance, leave, staff credentials and payroll.',
    permissions: [
      'settings.read',
      'staff.read',
      'hr.read',
      'hr.roster.manage',
      'hr.attendance.manage',
      'hr.attendance.self',
      'hr.leave.apply',
      'hr.leave.approve',
      'hr.payroll.read',
      'hr.payroll.manage',
    ],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  hr_payroll_run: { label: 'Payroll run', prefix: 'PAY', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

Nothing.

---

## 5. `frontend/shared/config/navigation.ts`

Import `CalendarClock`, `CalendarDays`, `CalendarOff`, `Fingerprint`, `IdCard` and `Wallet` from `lucide-react` (skip any that are already imported).
New group "HR", after "Staff and access":

```ts
  {
    label: "HR",
    items: [
      { href: "/hr/me", label: "My attendance", icon: Fingerprint, description: "Check in and out, your month, apply for leave", permission: "hr.attendance.self" },
      { href: "/hr/roster", label: "Duty roster", icon: CalendarClock, description: "Shifts and the weekly roster by department", permission: "hr.read" },
      { href: "/hr/attendance", label: "Attendance", icon: CalendarDays, description: "Mark check-in and check-out, monthly view per staff", permission: "hr.read" },
      { href: "/hr/leave", label: "Leave", icon: CalendarOff, description: "Leave applications to approve, leave types", permission: "hr.read" },
      { href: "/hr/credentials", label: "Credentials", icon: IdCard, description: "Licences and registrations, and what expires soon", permission: "hr.read" },
      { href: "/hr/payroll", label: "Payroll", icon: Wallet, description: "Salary structures, monthly payroll runs and payslips", permission: "hr.payroll.read" },
    ],
  },
```

---

## 6. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: HR
```

Just before `components:` (at the end of `paths:`):

```yaml
  /hr/shifts:
    get:
      tags: [ HR ]
      summary: Shift definitions
      description: 'Permission: hr.read.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ name, -name, startMinute, -startMinute ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/HrShift' } }
    post:
      tags: [ HR ]
      summary: Add a shift
      description: 'Permission: hr.roster.manage. An end at or before the start crosses midnight. 422 INVALID_SHIFT, DUPLICATE_SHIFT.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/HrShiftInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrShift' } } }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/shifts/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ HR ]
      summary: Edit or deactivate a shift
      description: 'Permission: hr.roster.manage. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/HrShiftInput'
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
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrShift' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/roster:
    get:
      tags: [ HR ]
      summary: A department's duty roster for one week, with overlap warnings
      description: 'Permission: hr.read. warnings lists people on overlapping shifts, also across departments.'
      parameters:
        - { name: departmentId, in: query, required: true, schema: { type: string, format: uuid } }
        - { name: weekStart, in: query, required: true, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrRoster' } } }
    put:
      tags: [ HR ]
      summary: Replace a department's week of duties
      description: 'Permission: hr.roster.manage. Overlapping duties are saved and returned as warnings. 422 OUTSIDE_WEEK, DUPLICATE_DUTY, INVALID_SHIFT, INVALID_STAFF, INVALID_DEPARTMENT.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ departmentId, weekStart, entries ]
              properties:
                departmentId: { type: string, format: uuid }
                weekStart: { type: string, format: date }
                entries:
                  type: array
                  items:
                    type: object
                    required: [ staffId, shiftId, dutyDate ]
                    properties:
                      staffId: { type: string, format: uuid }
                      shiftId: { type: string, format: uuid }
                      dutyDate: { type: string, format: date }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrRoster' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/attendance/check-in:
    post:
      tags: [ HR ]
      summary: Mark a staff member's check-in
      description: 'Permission: hr.attendance.manage. at defaults to now. 422 ALREADY_CHECKED_IN, FUTURE_TIME, INVALID_STAFF.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/HrMarkAttendanceInput' }
      responses:
        '201':
          description: Checked in
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrAttendance' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/attendance/check-out:
    post:
      tags: [ HR ]
      summary: Mark a staff member's check-out (closes the open check-in, also from the day before)
      description: 'Permission: hr.attendance.manage. 422 NOT_CHECKED_IN, INVALID_TIME.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/HrMarkAttendanceInput' }
      responses:
        '200':
          description: Checked out
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrAttendance' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/attendance:
    get:
      tags: [ HR ]
      summary: One staff member's month, day by day
      description: 'Permission: hr.read. A rostered past day with no check-in and no approved leave is ABSENT.'
      parameters:
        - { name: staffId, in: query, required: true, schema: { type: string, format: uuid } }
        - { name: month, in: query, required: true, schema: { type: string, example: 2026-12 } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrMonthAttendance' } } }
  /hr/me/attendance/check-in:
    post:
      tags: [ HR ]
      summary: Check yourself in now
      description: 'Permission: hr.attendance.self. 422 NO_STAFF_PROFILE, ALREADY_CHECKED_IN.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        content:
          application/json:
            schema: { type: object, properties: { note: { type: string, nullable: true, maxLength: 200 } } }
      responses:
        '201':
          description: Checked in
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrAttendance' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/me/attendance/check-out:
    post:
      tags: [ HR ]
      summary: Check yourself out now
      description: 'Permission: hr.attendance.self. 422 NO_STAFF_PROFILE, NOT_CHECKED_IN.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        content:
          application/json:
            schema: { type: object, properties: { note: { type: string, nullable: true, maxLength: 200 } } }
      responses:
        '200':
          description: Checked out
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrAttendance' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/me/attendance:
    get:
      tags: [ HR ]
      summary: Your own month, day by day
      description: 'Permission: hr.attendance.self. 422 NO_STAFF_PROFILE.'
      parameters:
        - { name: month, in: query, required: true, schema: { type: string, example: 2026-12 } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrMonthAttendance' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/leave-types:
    get:
      tags: [ HR ]
      summary: Leave types with their yearly quota
      description: 'Permission: hr.read or hr.leave.apply.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { type: array, items: { $ref: '#/components/schemas/HrLeaveType' } } } }
    post:
      tags: [ HR ]
      summary: Add a leave type
      description: 'Permission: hr.leave.approve. 422 DUPLICATE_LEAVE_TYPE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/HrLeaveTypeInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveType' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/leave-types/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ HR ]
      summary: Edit or deactivate a leave type
      description: 'Permission: hr.leave.approve. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/HrLeaveTypeInput'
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
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveType' } } }
        '409': { $ref: '#/components/responses/Error' }
  /hr/leave:
    get:
      tags: [ HR ]
      summary: Leave applications, newest first
      description: 'Permission: hr.read.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - { name: status, in: query, schema: { type: string, enum: [ PENDING, APPROVED, REJECTED, CANCELLED ] } }
        - { name: staffId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ fromDate, -fromDate, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/HrLeaveApplication' } }
    post:
      tags: [ HR ]
      summary: Apply for leave (your own, or for someone else with hr.leave.approve)
      description: |
        Permission: hr.leave.apply. Paid leave is checked against the year's remaining balance, counting pending applications.
        422 NO_STAFF_PROFILE, INVALID_LEAVE_TYPE, LEAVE_OVERLAP, INSUFFICIENT_BALANCE (details.remaining). 403 for someone else without hr.leave.approve.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ leaveTypeId, fromDate, toDate ]
              properties:
                staffId: { type: string, format: uuid, nullable: true, description: Left out for your own leave }
                leaveTypeId: { type: string, format: uuid }
                fromDate: { type: string, format: date }
                toDate: { type: string, format: date }
                halfDay: { type: boolean, default: false, description: Only for a single day }
                reason: { type: string, nullable: true, maxLength: 300 }
      responses:
        '201':
          description: Applied
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveApplication' } } }
        '400': { $ref: '#/components/responses/ValidationError' }
        '403': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/leave/balance:
    get:
      tags: [ HR ]
      summary: A staff member's leave balance for a year
      description: 'Permission: hr.read.'
      parameters:
        - { name: staffId, in: query, required: true, schema: { type: string, format: uuid } }
        - { name: year, in: query, required: true, schema: { type: integer } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveBalance' } } }
  /hr/leave/{id}/approve:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ HR ]
      summary: Approve a pending application
      description: 'Permission: hr.leave.approve. 422 SELF_APPROVAL (your own application), LEAVE_NOT_PENDING. 409 stale version.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/HrDecisionInput' }
      responses:
        '200':
          description: Approved
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveApplication' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/leave/{id}/reject:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ HR ]
      summary: Reject a pending application
      description: 'Permission: hr.leave.approve. 422 SELF_APPROVAL, LEAVE_NOT_PENDING. 409 stale version.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/HrDecisionInput' }
      responses:
        '200':
          description: Rejected
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveApplication' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/leave/{id}/cancel:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ HR ]
      summary: Cancel a pending or approved application
      description: 'Permission: hr.leave.apply (your own; anyone''s with hr.leave.approve). 422 LEAVE_NOT_ACTIVE. 409 stale version.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { type: object, required: [ version ], properties: { version: { type: integer } } }
      responses:
        '200':
          description: Cancelled
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveApplication' } } }
        '403': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/me/leave:
    get:
      tags: [ HR ]
      summary: Your own leave applications
      description: 'Permission: hr.leave.apply. 422 NO_STAFF_PROFILE.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ fromDate, -fromDate, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/HrLeaveApplication' } }
  /hr/me/leave/balance:
    get:
      tags: [ HR ]
      summary: Your own leave balance for a year
      description: 'Permission: hr.leave.apply. 422 NO_STAFF_PROFILE.'
      parameters:
        - { name: year, in: query, required: true, schema: { type: integer } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrLeaveBalance' } } }
  /hr/credentials:
    get:
      tags: [ HR ]
      summary: Staff licences and registrations, soonest expiry first
      description: 'Permission: hr.read. expiring=true lists those expired or expiring within 60 days. Search by kind or number.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: staffId, in: query, schema: { type: string, format: uuid } }
        - { name: expiring, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ expiresOn, -expiresOn, kind, -kind ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/HrCredential' } }
    post:
      tags: [ HR ]
      summary: Record a licence or registration
      description: 'Permission: hr.attendance.manage. 422 INVALID_STAFF, INVALID_DATE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/HrCredentialInput'
                - type: object
                  required: [ staffId ]
                  properties:
                    staffId: { type: string, format: uuid }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrCredential' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/credentials/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ HR ]
      summary: Edit a credential (for a renewal)
      description: 'Permission: hr.attendance.manage. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/HrCredentialInput'
                - type: object
                  required: [ version ]
                  properties:
                    version: { type: integer }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrCredential' } } }
        '409': { $ref: '#/components/responses/Error' }
  /hr/credentials/{id}/document:
    parameters:
      - $ref: '#/components/parameters/id'
    put:
      tags: [ HR ]
      summary: Upload the scanned document (PDF, JPEG or PNG)
      description: 'Permission: hr.attendance.manage. The type is checked from the contents. 413 FILE_TOO_LARGE; 422 FILE_REQUIRED, UNSUPPORTED_FILE_TYPE.'
      requestBody:
        required: true
        content:
          multipart/form-data:
            schema:
              type: object
              required: [ file ]
              properties:
                file: { type: string, format: binary }
      responses:
        '200':
          description: Uploaded
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrCredential' } } }
        '422': { $ref: '#/components/responses/Error' }
    get:
      tags: [ HR ]
      summary: Open the scanned document
      description: 'Permission: hr.read.'
      responses:
        '200':
          description: The file
          content:
            application/pdf: { schema: { type: string, format: binary } }
            image/png: { schema: { type: string, format: binary } }
            image/jpeg: { schema: { type: string, format: binary } }
        '404': { $ref: '#/components/responses/Error' }
  /hr/salary-structures:
    get:
      tags: [ HR ]
      summary: Salary structures
      description: 'Permission: hr.payroll.read. Amounts in paise.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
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
                      data: { type: array, items: { $ref: '#/components/schemas/HrSalaryStructure' } }
  /hr/salary-structures/{staffId}:
    parameters:
      - { name: staffId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [ HR ]
      summary: One staff member's salary structure
      description: 'Permission: hr.payroll.read. 404 when none is set.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrSalaryStructure' } } }
        '404': { $ref: '#/components/responses/Error' }
    put:
      tags: [ HR ]
      summary: Set or change a staff member's salary structure
      description: 'Permission: hr.payroll.manage. version is required when a structure exists (409 when stale). Amounts are not written to the audit log.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ basicMinor ]
              properties:
                version: { type: integer }
                basicMinor: { type: integer, minimum: 0 }
                allowances: { type: array, items: { $ref: '#/components/schemas/HrLineItem' } }
                deductions: { type: array, items: { $ref: '#/components/schemas/HrLineItem' } }
                pfRateBp: { type: integer, minimum: 0, maximum: 10000, description: Basis points of the earned basic }
                esiRateBp: { type: integer, minimum: 0, maximum: 10000, description: Basis points of the earned gross }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrSalaryStructure' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/payroll-runs:
    get:
      tags: [ HR ]
      summary: Monthly payroll runs, newest first
      description: 'Permission: hr.payroll.read.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - { name: status, in: query, schema: { type: string, enum: [ DRAFT, FINALISED ] } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ period, -period ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/HrPayrollRun' } }
    post:
      tags: [ HR ]
      summary: Run payroll for a month (DRAFT, one payslip per salary structure)
      description: |
        Permission: hr.payroll.manage. Numbered from the hr_payroll_run sequence (PAY).
        Earnings are prorated by payable days: the days in the month less absent rostered days and approved unpaid leave.
        422 RUN_EXISTS.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ year, month ]
              properties:
                year: { type: integer }
                month: { type: integer, minimum: 1, maximum: 12 }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrPayrollRunDetail' } } }
        '422': { $ref: '#/components/responses/Error' }
  /hr/payroll-runs/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ HR ]
      summary: A payroll run with its payslips
      description: 'Permission: hr.payroll.read. The read is audited.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrPayrollRunDetail' } } }
        '404': { $ref: '#/components/responses/Error' }
  /hr/payroll-runs/{id}/recompute:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ HR ]
      summary: Recompute a draft run from the latest attendance, leave and structures
      description: 'Permission: hr.payroll.manage. 422 RUN_LOCKED. 409 stale version.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { type: object, required: [ version ], properties: { version: { type: integer } } }
      responses:
        '200':
          description: Recomputed
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrPayrollRunDetail' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/payroll-runs/{id}/finalise:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ HR ]
      summary: Finalise (lock) a draft run
      description: 'Permission: hr.payroll.manage. 422 RUN_LOCKED, RUN_EMPTY. 409 stale version.'
      requestBody:
        required: true
        content:
          application/json:
            schema: { type: object, required: [ version ], properties: { version: { type: integer } } }
      responses:
        '200':
          description: Finalised
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrPayrollRunDetail' } } }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /hr/payslips/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ HR ]
      summary: One payslip, to view and print
      description: 'Permission: hr.payroll.read. The read is audited.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: { type: object, required: [ data ], properties: { data: { $ref: '#/components/schemas/HrPayslipDetail' } } }
        '404': { $ref: '#/components/responses/Error' }
```

At the end of the file (under `components: schemas:`):

```yaml
    HrShiftInput:
      type: object
      required: [ name, startTime, endTime ]
      properties:
        name: { type: string, maxLength: 40 }
        startTime: { type: string, example: '20:00' }
        endTime: { type: string, example: '08:00', description: At or before startTime means the next day }

    HrShift:
      type: object
      required: [ id, name, startTime, endTime, crossesMidnight, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        startTime: { type: string, example: '20:00' }
        endTime: { type: string, example: '08:00' }
        crossesMidnight: { type: boolean }
        isActive: { type: boolean }
        version: { type: integer }

    HrRoster:
      type: object
      required: [ departmentId, weekStart, weekEnd, entries, warnings ]
      properties:
        departmentId: { type: string, format: uuid }
        weekStart: { type: string, format: date }
        weekEnd: { type: string, format: date }
        entries:
          type: array
          items:
            type: object
            required: [ id, staffId, staffName, shiftId, shiftName, dutyDate ]
            properties:
              id: { type: string, format: uuid }
              staffId: { type: string, format: uuid }
              staffName: { type: string, nullable: true }
              shiftId: { type: string, format: uuid }
              shiftName: { type: string }
              dutyDate: { type: string, format: date }
        warnings:
          type: array
          items:
            type: object
            required: [ staffId, staffName, message ]
            properties:
              staffId: { type: string, format: uuid }
              staffName: { type: string, nullable: true }
              message: { type: string }

    HrMarkAttendanceInput:
      type: object
      required: [ staffId ]
      properties:
        staffId: { type: string, format: uuid }
        at: { type: string, format: date-time, nullable: true, description: Defaults to now }
        note: { type: string, nullable: true, maxLength: 200 }

    HrAttendance:
      type: object
      required: [ id, staffId, workDate, checkInAt, checkOutAt, source, note, version ]
      properties:
        id: { type: string, format: uuid }
        staffId: { type: string, format: uuid }
        workDate: { type: string, format: date }
        checkInAt: { type: string, format: date-time }
        checkOutAt: { type: string, format: date-time, nullable: true }
        source: { type: string, enum: [ SELF, HR ] }
        note: { type: string, nullable: true }
        version: { type: integer }

    HrMonthAttendance:
      type: object
      required: [ staffId, staffName, month, days, summary ]
      properties:
        staffId: { type: string, format: uuid }
        staffName: { type: string, nullable: true }
        month: { type: string, example: 2026-12 }
        days:
          type: array
          items:
            type: object
            required: [ date, status, shifts, attendance, leaveType ]
            properties:
              date: { type: string, format: date }
              status: { type: string, enum: [ PRESENT, ABSENT, LEAVE, OFF ] }
              shifts: { type: array, items: { type: string } }
              attendance: { allOf: [ { $ref: '#/components/schemas/HrAttendance' } ], nullable: true }
              leaveType: { type: string, nullable: true }
        summary:
          type: object
          required: [ present, absent, onLeave, off ]
          properties:
            present: { type: integer }
            absent: { type: integer }
            onLeave: { type: integer }
            off: { type: integer }

    HrLeaveTypeInput:
      type: object
      required: [ code, name, yearlyQuota, isPaid ]
      properties:
        code: { type: string, maxLength: 10 }
        name: { type: string, maxLength: 60 }
        yearlyQuota: { type: integer, minimum: 0, maximum: 365 }
        isPaid: { type: boolean, description: Unpaid leave reduces the month's salary }

    HrLeaveType:
      type: object
      required: [ id, code, name, yearlyQuota, isPaid, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        yearlyQuota: { type: integer }
        isPaid: { type: boolean }
        isActive: { type: boolean }
        version: { type: integer }

    HrDecisionInput:
      type: object
      required: [ version ]
      properties:
        version: { type: integer }
        note: { type: string, nullable: true, maxLength: 300 }

    HrLeaveApplication:
      type: object
      required: [ id, staff, leaveType, fromDate, toDate, halfDay, days, reason, status, appliedByName, decidedByName, decidedAt, decisionNote, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        staff:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        leaveType:
          type: object
          required: [ id, code, name, isPaid ]
          properties:
            id: { type: string, format: uuid }
            code: { type: string }
            name: { type: string }
            isPaid: { type: boolean }
        fromDate: { type: string, format: date }
        toDate: { type: string, format: date }
        halfDay: { type: boolean }
        days: { type: number, example: 2.5 }
        reason: { type: string, nullable: true }
        status: { type: string, enum: [ PENDING, APPROVED, REJECTED, CANCELLED ] }
        appliedByName: { type: string, nullable: true }
        decidedByName: { type: string, nullable: true }
        decidedAt: { type: string, format: date-time, nullable: true }
        decisionNote: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }

    HrLeaveBalance:
      type: object
      required: [ staffId, year, balances ]
      properties:
        staffId: { type: string, format: uuid }
        year: { type: integer }
        balances:
          type: array
          items:
            type: object
            required: [ leaveType, quota, used, pending, remaining ]
            properties:
              leaveType: { $ref: '#/components/schemas/HrLeaveType' }
              quota: { type: integer }
              used: { type: number }
              pending: { type: number }
              remaining: { type: number, nullable: true, description: Null for unpaid leave }

    HrCredentialInput:
      type: object
      required: [ kind, number, authority ]
      properties:
        kind: { type: string, maxLength: 80, example: Medical council registration }
        number: { type: string, maxLength: 60 }
        authority: { type: string, maxLength: 120 }
        issuedOn: { type: string, format: date, nullable: true }
        expiresOn: { type: string, format: date, nullable: true }

    HrCredential:
      type: object
      required: [ id, staff, kind, number, authority, issuedOn, expiresOn, status, document, version ]
      properties:
        id: { type: string, format: uuid }
        staff:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        kind: { type: string }
        number: { type: string }
        authority: { type: string }
        issuedOn: { type: string, format: date, nullable: true }
        expiresOn: { type: string, format: date, nullable: true }
        status: { type: string, enum: [ VALID, EXPIRING, EXPIRED, NO_EXPIRY ], description: EXPIRING means within 60 days }
        document:
          type: object
          nullable: true
          required: [ fileName, mimeType, sizeBytes ]
          properties:
            fileName: { type: string, nullable: true }
            mimeType: { type: string, nullable: true }
            sizeBytes: { type: integer, nullable: true }
        version: { type: integer }

    HrLineItem:
      type: object
      required: [ name, amountMinor ]
      properties:
        name: { type: string, maxLength: 40 }
        amountMinor: { type: integer, minimum: 0, description: Paise }

    HrSalaryStructure:
      type: object
      required: [ id, staff, basicMinor, allowances, deductions, pfRateBp, esiRateBp, version ]
      properties:
        id: { type: string, format: uuid }
        staff:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        basicMinor: { type: integer }
        allowances: { type: array, items: { $ref: '#/components/schemas/HrLineItem' } }
        deductions: { type: array, items: { $ref: '#/components/schemas/HrLineItem' } }
        pfRateBp: { type: integer }
        esiRateBp: { type: integer }
        version: { type: integer }

    HrPayrollRun:
      type: object
      required: [ id, runNumber, year, month, status, grossMinor, netMinor, finalisedAt, version ]
      properties:
        id: { type: string, format: uuid }
        runNumber: { type: string, example: PAY-2026-000012 }
        year: { type: integer }
        month: { type: integer }
        status: { type: string, enum: [ DRAFT, FINALISED ] }
        grossMinor: { type: integer }
        netMinor: { type: integer }
        finalisedAt: { type: string, format: date-time, nullable: true }
        version: { type: integer }

    HrPayslip:
      type: object
      required: [ id, runId, staffId, staffName, daysInMonth, absentDays, unpaidLeaveDays, payableDays, earnings, deductions, grossMinor, totalDeductionsMinor, netMinor ]
      properties:
        id: { type: string, format: uuid }
        runId: { type: string, format: uuid }
        staffId: { type: string, format: uuid }
        staffName: { type: string }
        daysInMonth: { type: integer }
        absentDays: { type: number }
        unpaidLeaveDays: { type: number }
        payableDays: { type: number }
        earnings: { type: array, items: { $ref: '#/components/schemas/HrLineItem' } }
        deductions: { type: array, items: { $ref: '#/components/schemas/HrLineItem' } }
        grossMinor: { type: integer }
        totalDeductionsMinor: { type: integer }
        netMinor: { type: integer }

    HrPayrollRunDetail:
      allOf:
        - $ref: '#/components/schemas/HrPayrollRun'
        - type: object
          required: [ payslips ]
          properties:
            payslips: { type: array, items: { $ref: '#/components/schemas/HrPayslip' } }

    HrPayslipDetail:
      allOf:
        - $ref: '#/components/schemas/HrPayslip'
        - type: object
          required: [ run ]
          properties:
            run: { $ref: '#/components/schemas/HrPayrollRun' }
```

---

## 7. Docs (`docs/features.md`, section 3 Staff)

- "Duty roster and shift scheduling": `v1 (built)`. Shifts (night shifts cross midnight), a weekly roster per department, overlap warnings.
- "Attendance and leave management": `v1 (built)`. Check-in and check-out by HR or by self, a monthly view, leave types with a yearly quota, apply/approve/reject/cancel, a balance per year.
- "Payroll and salary slips": `v1 (built)`. A salary structure (paise, PF/ESI), a monthly run prorated by absences and unpaid leave, DRAFT -> FINALISED, payslip print.
- "Credentials and license expiry tracking": `v1 (built)`. Number, authority, expiry, scanned document, and an expiring-in-60-days list.

---

## Left for polish

- Copy last week's roster; a richer roster grid (today it is a plain table with one shift select per staff and day).
- Edit or delete an attendance mark afterwards (HR can only check in and out at a given time).
- Notifications when leave is decided or a credential is about to expire (no events are published).
- Payslip PDF or e-mail, bank export, employer PF/ESI share, TDS, salary revisions with effective dates.
- Leave carry-forward and encashment, and a holiday calendar.
- Search and sort on the salary structure list.
- Deleting a credential: the `deleted_at` column exists, but there is no endpoint yet.
- Frontend screen tests beyond the payroll and leave screens.

---

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` pass. `npx vitest run src/modules/hr` passes (16 tests).
  `npx tsc --noEmit`: the only errors in hr files are the missing `hr.*` permission strings (hr.routes.ts) and
  the `hr_payroll_run` ID key (hr.service.ts). Sections 2 and 3 above supply both.
- Frontend: `npx tsc --noEmit`: the only errors in hr files are in `features/hr/contract-check.ts`, which is expected until
  the openapi blocks are pasted and `npm run gen:api` is run. `npx eslint features/hr "app/(dashboard)/hr"` is clean.
  `npx vitest run features/hr` passes (8 tests).
- `routes.test.ts` passes only once the openapi paths (section 6) and `app.ts` (section 1) are pasted.
- Route note: `/hr/payroll/payslips/[id]` sits beside `/hr/payroll/[id]`; the static `payslips` segment wins.
  Both detail pages type `params` by hand (`Promise<{ id: string }>`) rather than `PageProps<...>`, because the
  route types were stale when this was written. Switch them to `PageProps` after `npx next typegen` if you prefer.
