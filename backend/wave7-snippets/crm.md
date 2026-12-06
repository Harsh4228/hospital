# CRM module: entries for the shared files

The `crm` module (backend `src/modules/crm`, schema `crm.prisma`, migration `20261206550000_crm`,
frontend `features/crm` and `app/(dashboard)/crm`) is built, but it does not edit the shared files.
Paste the blocks below. Until you do, backend `npm run typecheck` fails only on the missing `crm.*`
permission strings; frontend `contract-check.ts` fails until `openapi.yaml` has the schemas and
`npm run gen:api` is run.

After pasting: `npm run db:deploy`, `npm run db:seed` (syncs permissions and role bundles), and
`npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { crmRoutes } from './modules/crm/crm.routes.ts';
```

With the other event registrations' imports:

```ts
import { registerCrmPatientsMerged } from './modules/crm/index.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(crmRoutes);
```

With the other `register...PatientsMerged()` calls:

```ts
  registerCrmPatientsMerged();
```

Portal feedback (see "Other modules" below): once `portalService.listFeedback` exists, add next to
the registrations:

```ts
import { registerCrmFeedbackSource } from './modules/crm/index.ts';
import { portalService } from './modules/portal/index.ts';
// ...
  registerCrmFeedbackSource((ctx, query) => portalService.listFeedback(ctx, query));
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'crm.read': { module: 'crm', description: 'View enquiries, follow-ups, campaigns, referral sources, complaints and patient feedback (patient-linked reads are audited)' },
  'crm.manage': { module: 'crm', description: 'Log and update enquiries and follow-ups, run campaigns and messages, and keep the referral source list' },
  'crm.complaints.manage': { module: 'crm', description: 'Log complaints, assign them and move them to resolved and closed' },
```

Default role bundles (`DEFAULT_ROLES`). Add to the existing role:

- `front_desk`: `'crm.read'`, `'crm.manage'`

New role (after `front_desk`):

```ts
  {
    key: 'crm',
    name: 'Patient relations',
    description: 'Enquiries and follow-ups, campaigns, referral sources, complaints and feedback.',
    permissions: ['settings.read', 'patients.read', 'notifications.outbound.read', 'crm.read', 'crm.manage', 'crm.complaints.manage'],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

None.

## 4. `backend/src/common/events.ts`

None. The module subscribes to the existing `PatientsMerged` event.

---

## 5. `frontend/shared/config/navigation.ts`

Import `PhoneCall`, `ListTodo`, `Megaphone`, `MessageSquareWarning`, `Handshake` from `lucide-react`.
New group after "Front desk" (or inside it, if there is no such group):

```ts
  {
    label: "Patient relations",
    items: [
      { href: "/crm", label: "Enquiries", icon: PhoneCall, description: "Leads from calls, walk-ins, camps and referrals, and where each one stands", permission: "crm.read" },
      { href: "/crm/tasks", label: "Follow-ups", icon: ListTodo, description: "Calls due today and overdue, by owner", permission: "crm.read" },
      { href: "/crm/campaigns", label: "Campaigns", icon: Megaphone, description: "Camps and campaigns, and messages to their leads", permission: "crm.read" },
      { href: "/crm/complaints", label: "Complaints", icon: MessageSquareWarning, description: "Complaints desk and patient feedback", permission: "crm.read" },
      { href: "/crm/referrals", label: "Referral sources", icon: Handshake, description: "Referring doctors and agents, with referrals per month", permission: "crm.read" },
    ],
  },
```

---

## 6. `backend/openapi.yaml`

In `tags:` (at the end):

```yaml
  - name: CRM
```

Paths (just before `components:`):

```yaml
  /crm/assignees:
    get:
      tags: [ CRM ]
      summary: Staff who can own enquiries or take complaints
      description: 'Permission: crm.read. Active users of the branch holding crm.manage or crm.complaints.manage.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/CrmUserRef' } }
  /crm/leads:
    get:
      tags: [ CRM ]
      summary: Enquiries (leads), newest first
      description: 'Permission: crm.read. Search by name or phone digits.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/CrmLeadStatus' } }
        - { name: source, in: query, schema: { $ref: '#/components/schemas/CrmLeadSource' } }
        - { name: ownerId, in: query, schema: { type: string, format: uuid } }
        - { name: campaignId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ fullName, -fullName, createdAt, -createdAt, nextFollowUpOn, -nextFollowUpOn ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/CrmLead' } }
    post:
      tags: [ CRM ]
      summary: Log an enquiry
      description: |
        Permission: crm.manage. The owner defaults to the user logging it.
        422 INVALID_DEPARTMENT, INVALID_CAMPAIGN, INVALID_REFERRAL_SOURCE, INVALID_OWNER.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CrmLeadInput' }
      responses:
        '201':
          description: Logged
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmLead' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/leads/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ CRM ]
      summary: One enquiry
      description: 'Permission: crm.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmLead' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ CRM ]
      summary: Edit an enquiry (details, owner, next follow-up)
      description: 'Permission: crm.manage. 409 when the version is stale. 422 LEAD_CLOSED for a converted or lost enquiry.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/CrmLeadInput'
                - type: object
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
                  data: { $ref: '#/components/schemas/CrmLead' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/leads/{id}/status:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CRM ]
      summary: Move an enquiry along (contacted, appointment booked, converted, lost)
      description: |
        Permission: crm.manage. NEW -> CONTACTED -> APPOINTMENT_BOOKED -> CONVERTED, or LOST from any open
        status. LOST needs a reason. CONVERTED may link the patient record. Converted and lost are final.
        422 INVALID_TRANSITION, LOST_REASON_REQUIRED. 404 when the patient is not found. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, status ]
              properties:
                version: { type: integer }
                status: { type: string, enum: [ CONTACTED, APPOINTMENT_BOOKED, CONVERTED, LOST ] }
                lostReason: { type: string, nullable: true, maxLength: 300 }
                patientId: { type: string, format: uuid, nullable: true }
      responses:
        '200':
          description: Moved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmLead' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/tasks:
    get:
      tags: [ CRM ]
      summary: Follow-up tasks, first due first
      description: |
        Permission: crm.read. due=TODAY (open, due today), OVERDUE (open, due before today), OPEN, DONE.
        mine=true keeps the caller's own; ownerId picks another owner.
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - { name: due, in: query, schema: { type: string, enum: [ TODAY, OVERDUE, OPEN, DONE ] } }
        - { name: mine, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: ownerId, in: query, schema: { type: string, format: uuid } }
        - { name: leadId, in: query, schema: { type: string, format: uuid } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/CrmTask' } }
    post:
      tags: [ CRM ]
      summary: Add a follow-up task to an enquiry
      description: |
        Permission: crm.manage. The owner defaults to the enquiry's owner, else the caller. Sets the
        enquiry's next follow-up date when it is later or empty. 422 LEAD_CLOSED, INVALID_OWNER.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ leadId, dueOn ]
              properties:
                leadId: { type: string, format: uuid }
                dueOn: { type: string, format: date }
                note: { type: string, nullable: true, maxLength: 300 }
                ownerId: { type: string, format: uuid, nullable: true }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmTask' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/tasks/{id}/complete:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CRM ]
      summary: Record the outcome of a follow-up
      description: 'Permission: crm.manage. 422 TASK_DONE when already done. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, outcome ]
              properties:
                version: { type: integer }
                outcome: { type: string, minLength: 2, maxLength: 500 }
      responses:
        '200':
          description: Done
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmTask' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/campaigns:
    get:
      tags: [ CRM ]
      summary: Campaigns and camps, newest start first
      description: 'Permission: crm.read. Search by name.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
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
                      data: { type: array, items: { $ref: '#/components/schemas/CrmCampaign' } }
    post:
      tags: [ CRM ]
      summary: Add a campaign
      description: 'Permission: crm.manage. 422 INVALID_DATES when the end is before the start.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CrmCampaignInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmCampaign' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/campaigns/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ CRM ]
      summary: Edit a campaign
      description: 'Permission: crm.manage. 409 when the version is stale. 422 INVALID_DATES.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/CrmCampaignInput'
                - type: object
                  required: [ version ]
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
                  data: { $ref: '#/components/schemas/CrmCampaign' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/campaigns/{id}/messages:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CRM ]
      summary: Message the campaign's open enquiries
      description: |
        Permission: crm.manage. Queues one SMS or WhatsApp message per open enquiry of the campaign (not
        lost, at most 500) through the notifications outbox. With MESSAGING_PROVIDER off the messages are
        kept as not sent and can be resent from the outbox (decision 0021).
        422 CHANNEL_NOT_MESSAGING (campaign channel is not SMS or WhatsApp), NO_RECIPIENTS.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ body ]
              properties:
                body: { type: string, minLength: 5, maxLength: 600 }
      responses:
        '201':
          description: Queued
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data:
                    type: object
                    required: [ queued, messagingEnabled, campaign ]
                    properties:
                      queued: { type: integer }
                      messagingEnabled: { type: boolean }
                      campaign: { $ref: '#/components/schemas/CrmCampaign' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/referral-sources:
    get:
      tags: [ CRM ]
      summary: Referring doctors and agents
      description: 'Permission: crm.read. Search by name or organisation.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: activeOnly, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/CrmReferralSource' } }
    post:
      tags: [ CRM ]
      summary: Add a referral source
      description: 'Permission: crm.manage. 422 DUPLICATE_SOURCE (same name).'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CrmReferralSourceInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmReferralSource' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/referral-sources/report:
    get:
      tags: [ CRM ]
      summary: Referrals per month by source
      description: 'Permission: crm.read. Enquiries logged with a referral source, counted by month in the hospital time zone. from and to are YYYY-MM (at most 24 months); default the last 6 months.'
      parameters:
        - { name: from, in: query, schema: { type: string, pattern: '^\d{4}-\d{2}$' } }
        - { name: to, in: query, schema: { type: string, pattern: '^\d{4}-\d{2}$' } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmReferralReport' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/referral-sources/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ CRM ]
      summary: Edit or retire a referral source
      description: 'Permission: crm.manage. 409 when the version is stale. 422 DUPLICATE_SOURCE.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/CrmReferralSourceInput'
                - type: object
                  required: [ version ]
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
                  data: { $ref: '#/components/schemas/CrmReferralSource' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/complaints:
    get:
      tags: [ CRM ]
      summary: Complaints, newest first
      description: 'Permission: crm.read. Search by complainant name. Reading a list filtered to a patient is audited with that patient.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/CrmComplaintStatus' } }
        - { name: severity, in: query, schema: { $ref: '#/components/schemas/CrmComplaintSeverity' } }
        - { name: category, in: query, schema: { $ref: '#/components/schemas/CrmComplaintCategory' } }
        - { name: assignedTo, in: query, schema: { type: string, format: uuid } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by: the name for A to Z (oldest first), with a leading - for Z to A (newest first). Without it the list keeps its usual order.", schema: { type: string, enum: [ createdAt, -createdAt, severity, -severity ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/CrmComplaint' } }
    post:
      tags: [ CRM ]
      summary: Log a complaint
      description: |
        Permission: crm.complaints.manage. The patient is optional. Response time target by severity:
        HIGH 24 h, MEDIUM 72 h, LOW 7 days. 404 when the patient is not found. 422 INVALID_OWNER.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/CrmComplaintInput' }
      responses:
        '201':
          description: Logged
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmComplaint' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/complaints/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ CRM ]
      summary: One complaint
      description: 'Permission: crm.read. Audited with the patient when one is linked.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmComplaint' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ CRM ]
      summary: Edit a complaint (category, severity, description, assignee)
      description: 'Permission: crm.complaints.manage. 422 COMPLAINT_CLOSED, INVALID_OWNER. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, category, severity, description ]
              properties:
                version: { type: integer }
                category: { $ref: '#/components/schemas/CrmComplaintCategory' }
                severity: { $ref: '#/components/schemas/CrmComplaintSeverity' }
                description: { type: string, minLength: 5, maxLength: 2000 }
                assignedTo: { type: string, format: uuid, nullable: true }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmComplaint' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/complaints/{id}/status:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ CRM ]
      summary: Move a complaint along (in progress, resolved, closed, or reopen)
      description: |
        Permission: crm.complaints.manage. OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED; OPEN may go straight
        to RESOLVED, and RESOLVED may be reopened to IN_PROGRESS. RESOLVED needs the resolution; the
        turnaround time (TAT) is from logging to resolving. 422 INVALID_TRANSITION, RESOLUTION_REQUIRED.
        409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, status ]
              properties:
                version: { type: integer }
                status: { type: string, enum: [ IN_PROGRESS, RESOLVED, CLOSED ] }
                resolution: { type: string, nullable: true, maxLength: 2000 }
      responses:
        '200':
          description: Moved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/CrmComplaint' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /crm/feedback:
    get:
      tags: [ CRM ]
      summary: Feedback patients left on the patient portal, newest first
      description: 'Permission: crm.read. available is false (and the list empty) until the portal module supplies feedback.'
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
                    required: [ data, available ]
                    properties:
                      available: { type: boolean }
                      data: { type: array, items: { $ref: '#/components/schemas/CrmFeedback' } }
```

Schemas (at the end of the file, under `components: schemas:`, 4-space indent):

```yaml
    CrmUserRef:
      type: object
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string, nullable: true }
    CrmNamedRef:
      type: object
      required: [ id, name ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
    CrmLeadSource:
      type: string
      enum: [ WALK_IN, PHONE, WEBSITE, CAMP, REFERRAL, CAMPAIGN ]
    CrmLeadStatus:
      type: string
      enum: [ NEW, CONTACTED, APPOINTMENT_BOOKED, CONVERTED, LOST ]
    CrmLeadInput:
      type: object
      required: [ fullName, phone, source ]
      properties:
        fullName: { type: string, minLength: 2, maxLength: 120 }
        phone: { type: string, description: Indian mobile or landline; stored as digits }
        source: { $ref: '#/components/schemas/CrmLeadSource' }
        interest: { type: string, nullable: true, maxLength: 200, description: Service or treatment asked about }
        departmentId: { type: string, format: uuid, nullable: true }
        campaignId: { type: string, format: uuid, nullable: true }
        referralSourceId: { type: string, format: uuid, nullable: true }
        ownerId: { type: string, format: uuid, nullable: true }
        nextFollowUpOn: { type: string, format: date, nullable: true }
        note: { type: string, nullable: true, maxLength: 500 }
    CrmLead:
      type: object
      required: [ id, fullName, phone, source, interest, department, campaign, referralSource, status, lostReason, owner, nextFollowUpOn, patientId, convertedAt, note, openTasks, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        fullName: { type: string }
        phone: { type: string }
        source: { $ref: '#/components/schemas/CrmLeadSource' }
        interest: { type: string, nullable: true }
        department: { allOf: [ { $ref: '#/components/schemas/CrmNamedRef' } ], nullable: true }
        campaign: { allOf: [ { $ref: '#/components/schemas/CrmNamedRef' } ], nullable: true }
        referralSource: { allOf: [ { $ref: '#/components/schemas/CrmNamedRef' } ], nullable: true }
        status: { $ref: '#/components/schemas/CrmLeadStatus' }
        lostReason: { type: string, nullable: true }
        owner: { allOf: [ { $ref: '#/components/schemas/CrmUserRef' } ], nullable: true }
        nextFollowUpOn: { type: string, format: date, nullable: true }
        patientId: { type: string, format: uuid, nullable: true }
        convertedAt: { type: string, format: date-time, nullable: true }
        note: { type: string, nullable: true }
        openTasks: { type: integer }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
    CrmTask:
      type: object
      required: [ id, lead, owner, dueOn, note, status, outcome, completedAt, overdue, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        lead:
          type: object
          required: [ id, fullName, phone, status ]
          properties:
            id: { type: string, format: uuid }
            fullName: { type: string }
            phone: { type: string }
            status: { $ref: '#/components/schemas/CrmLeadStatus' }
        owner: { $ref: '#/components/schemas/CrmUserRef' }
        dueOn: { type: string, format: date }
        note: { type: string, nullable: true }
        status: { type: string, enum: [ OPEN, DONE ] }
        outcome: { type: string, nullable: true }
        completedAt: { type: string, format: date-time, nullable: true }
        overdue: { type: boolean, description: Open and due before today }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
    CrmCampaignChannel:
      type: string
      enum: [ SMS, WHATSAPP, EMAIL, CAMP, SOCIAL, PRINT, OTHER ]
    CrmCampaignInput:
      type: object
      required: [ name, channel, startsOn ]
      properties:
        name: { type: string, minLength: 2, maxLength: 120 }
        channel: { $ref: '#/components/schemas/CrmCampaignChannel' }
        audience: { type: string, nullable: true, maxLength: 500 }
        startsOn: { type: string, format: date }
        endsOn: { type: string, format: date, nullable: true }
    CrmCampaign:
      type: object
      required: [ id, name, channel, audience, startsOn, endsOn, isActive, leadCount, messagesQueued, lastSentAt, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        channel: { $ref: '#/components/schemas/CrmCampaignChannel' }
        audience: { type: string, nullable: true }
        startsOn: { type: string, format: date }
        endsOn: { type: string, format: date, nullable: true }
        isActive: { type: boolean }
        leadCount: { type: integer }
        messagesQueued: { type: integer }
        lastSentAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
    CrmReferralKind:
      type: string
      enum: [ DOCTOR, AGENT, HOSPITAL, OTHER ]
    CrmReferralSourceInput:
      type: object
      required: [ name, kind ]
      properties:
        name: { type: string, minLength: 2, maxLength: 120 }
        kind: { $ref: '#/components/schemas/CrmReferralKind' }
        phone: { type: string, nullable: true }
        organisation: { type: string, nullable: true, maxLength: 120 }
    CrmReferralSource:
      type: object
      required: [ id, name, kind, phone, organisation, isActive, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        kind: { $ref: '#/components/schemas/CrmReferralKind' }
        phone: { type: string, nullable: true }
        organisation: { type: string, nullable: true }
        isActive: { type: boolean }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
    CrmReferralReport:
      type: object
      required: [ months, rows, totals ]
      properties:
        months: { type: array, items: { type: string, description: YYYY-MM } }
        rows:
          type: array
          items:
            type: object
            required: [ source, counts, total ]
            properties:
              source:
                type: object
                required: [ id, name, kind ]
                properties:
                  id: { type: string, format: uuid }
                  name: { type: string }
                  kind: { $ref: '#/components/schemas/CrmReferralKind' }
              counts: { type: array, items: { type: integer }, description: One per month in months }
              total: { type: integer }
        totals: { type: array, items: { type: integer }, description: All sources, one per month }
    CrmComplaintCategory:
      type: string
      enum: [ CLINICAL_CARE, STAFF_BEHAVIOUR, BILLING, WAITING_TIME, FACILITIES, FOOD, OTHER ]
    CrmComplaintSeverity:
      type: string
      enum: [ LOW, MEDIUM, HIGH ]
    CrmComplaintStatus:
      type: string
      enum: [ OPEN, IN_PROGRESS, RESOLVED, CLOSED ]
    CrmComplaintInput:
      type: object
      required: [ complainantName, category, severity, description ]
      properties:
        patientId: { type: string, format: uuid, nullable: true }
        complainantName: { type: string, minLength: 2, maxLength: 120 }
        complainantPhone: { type: string, nullable: true }
        category: { $ref: '#/components/schemas/CrmComplaintCategory' }
        severity: { $ref: '#/components/schemas/CrmComplaintSeverity' }
        description: { type: string, minLength: 5, maxLength: 2000 }
        assignedTo: { type: string, format: uuid, nullable: true }
    CrmComplaint:
      type: object
      required: [ id, patient, complainantName, complainantPhone, category, severity, description, assignedTo, status, resolution, resolvedAt, closedAt, dueBy, overdue, tatHours, createdAt, version ]
      properties:
        id: { type: string, format: uuid }
        patient: { allOf: [ { $ref: '#/components/schemas/PatientRef' } ], nullable: true }
        complainantName: { type: string }
        complainantPhone: { type: string, nullable: true }
        category: { $ref: '#/components/schemas/CrmComplaintCategory' }
        severity: { $ref: '#/components/schemas/CrmComplaintSeverity' }
        description: { type: string }
        assignedTo: { allOf: [ { $ref: '#/components/schemas/CrmUserRef' } ], nullable: true }
        status: { $ref: '#/components/schemas/CrmComplaintStatus' }
        resolution: { type: string, nullable: true }
        resolvedAt: { type: string, format: date-time, nullable: true }
        closedAt: { type: string, format: date-time, nullable: true }
        dueBy: { type: string, format: date-time, description: Target time to resolve, by severity }
        overdue: { type: boolean, description: Not resolved and past dueBy }
        tatHours: { type: number, nullable: true, description: Hours from logging to resolving, one decimal }
        createdAt: { type: string, format: date-time }
        version: { type: integer }
    CrmFeedback:
      type: object
      required: [ id, patient, rating, comment, submittedAt ]
      properties:
        id: { type: string, format: uuid }
        patient: { allOf: [ { $ref: '#/components/schemas/PatientRef' } ], nullable: true }
        rating: { type: integer, nullable: true, minimum: 1, maximum: 5 }
        comment: { type: string, nullable: true }
        submittedAt: { type: string, format: date-time }
```

---

## 7. Other modules

- **Portal feedback.** `portalService.listFeedback` was not exported by `backend/src/modules/portal/index.ts`
  when this module was built. CRM reads feedback through a source registered at startup
  (`registerCrmFeedbackSource` in `crm/index.ts`). Until one is registered, `GET /crm/feedback`
  returns `available: false` and an empty list. The source must have this signature (types in
  `crm/feedback-source.ts`):

  ```ts
  (ctx: AuthedContext, query: { page: number; pageSize: number }) =>
    Promise<{ data: { id: string; patientId: string | null; rating: number | null; comment: string | null; submittedAt: Date | string }[]; meta: { page: number; pageSize: number; total: number } }>
  ```

  If the portal's `listFeedback` returns a different shape, map it in the `app.ts` line from section 1.
  CRM looks the patients up itself (`patientsService.briefs`) and audits the read.
- **Notifications.** Uses the existing `outboundService.queue` export (template `crm_campaign`,
  entityType `crm_campaign`). No change needed.
- **Auth.** Uses the existing `usersService.idsWithPermission` and `usersService.names`.

## 8. Docs (`docs/features.md`)

Section 14, change:

```md
| Feedback and complaint collection | v1 (built: complaints desk with TAT in `crm`; portal feedback shown once the portal supplies it) | Patients, admin |
```

Add a new section after 14a:

```md
## 14b. Patient relations (`crm`)

| Feature | Priority | Main users |
|---|---|---|
| Enquiries (leads): source, interest, owner, NEW -> CONTACTED -> APPOINTMENT_BOOKED -> CONVERTED / LOST with reason, link to the patient | v1 (built) | Front desk, patient relations |
| Follow-up tasks with outcome; due today and overdue per owner | v1 (built) | Front desk, patient relations |
| Campaigns and camps; SMS / WhatsApp to their enquiries through the outbox (decision 0021) | v1 (built) | Patient relations |
| Complaints desk: category, severity, assignee, OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED, resolution and TAT | v1 (built) | Patient relations, admin |
| Referring doctors and agents, with referrals per month | v1 (built) | Patient relations, management |
```

## 9. Env

None. Campaign messages follow the existing `MESSAGING_PROVIDER` switch.

## 10. Left for polish

- Lead and complaint detail pages, and edit dialogs in the UI. The API has PATCH for leads, campaigns,
  referral sources and complaints; the UI only creates records and moves their status.
- Converting an enquiry with a patient link from the UI. The API takes `patientId`; the UI's "Mark
  converted" sends none. Booking an appointment from an enquiry.
- Retiring a campaign or referral source from the UI (PATCH `isActive`), and picking the report months.
- Screen tests. No screen here changes money or stock.

## 11. Verification

- Backend: `npx prisma validate` and `npx prisma generate` pass. `npx vitest run src/modules/crm`: 15 passed.
  `npx tsc --noEmit`: the only crm errors are in `crm.routes.ts` (the `crm.*` permission strings), fixed by section 2.
- The openapi blocks above parse as YAML (16 paths, 20 schemas). Every operation names its permission, and the
  blocks reference only the existing `PageMeta` and `PatientRef`.
- Frontend: `npx eslint features/crm "app/(dashboard)/crm"` is clean. `npx vitest run features/crm`: 4 passed.
  `npx tsc --noEmit`: only `features/crm/contract-check.ts` fails, until section 6 is pasted and `npm run gen:api` runs.
