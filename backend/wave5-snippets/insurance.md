# Insurance / TPA module: entries for the shared files

The `insurance` module (backend `src/modules/insurance`, schema `insurance.prisma`, migration
`20261206460000_insurance`, frontend `features/insurance` and `app/(dashboard)/insurance`) is built,
but does not edit shared files. Paste the blocks below. Until then backend `tsc` fails only on the
missing permission strings, the two ID keys and the `InsuranceClaimSettled` event; frontend
`contract-check.ts` fails until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:deploy`, `npm run db:seed` (permissions, role, ID formats), `npm run gen:api` in frontend.

Patients reuse: the patients module already stores a registration-time insurance card
(`insurerName`, `insurancePolicyNumber`, `insuranceValidUntil`, category, corporate name). Insurance
does not copy or edit it; `GET /insurance/policies` returns it read-only (`registration`) from
`patientsService.brief`, next to the structured, encrypted policies.

---

## 1. `backend/src/app.ts`

With the route imports:

```ts
import { insuranceRoutes } from './modules/insurance/insurance.routes.ts';
```

With the event-registration imports:

```ts
import { registerInsurancePatientsMerged } from './modules/insurance/index.ts';
```

With the `v1.use(...)` lines:

```ts
  v1.use(insuranceRoutes);
```

With the `register...PatientsMerged()` calls:

```ts
  registerInsurancePatientsMerged();
```

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'insurance.read': { module: 'insurance', description: 'View payers, patient policies, pre-authorisations and claims (patient-linked reads are audited)' },
  'insurance.manage': { module: 'insurance', description: 'Add patient policies, raise and track pre-authorisations and enhancements, submit and settle claims' },
  'insurance.masters.manage': { module: 'insurance', description: 'Add and edit insurers, TPAs, corporate and scheme payers' },
```

Add to existing roles in `DEFAULT_ROLES`:

- `billing`: `'insurance.read'`

New role (after `billing`):

```ts
  {
    key: 'insurance_desk',
    name: 'Insurance desk',
    description: 'Patient policies, TPA pre-authorisations and claims.',
    permissions: ['settings.read', 'patients.read', 'billing.read', 'ipd.read', 'insurance.read', 'insurance.manage', 'insurance.masters.manage'],
  },
```

(Check that `ipd.read` is the IPD read permission's exact name; the pre-auth screen links an admission by id.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  insurance_preauth: { label: 'Insurance pre-authorisation', prefix: 'PA', resetRule: 'CALENDAR_YEAR', padding: 6 },
  insurance_claim: { label: 'Insurance claim', prefix: 'CLM', resetRule: 'CALENDAR_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

```ts
// An insurance claim was settled (fully or in part) by the payer. Billing can record the payer's
// payment (settledMinor, with TDS) against the bill (inside the settlement transaction).
export interface InsuranceClaimSettledEvent {
  name: 'InsuranceClaimSettled';
  claimId: string;
  claimNumber: string;
  billId: string;
  patientId: string;
  // The TPA if the policy has one, else the insurer.
  payerName: string;
  claimedMinor: number;
  settledMinor: number;
  tdsMinor: number;
  disallowedMinor: number;
  // YYYY-MM-DD
  settledOn: string;
  settlementReference: string | null;
  branchId: string;
  hospitalId: string;
}
```

And in `DomainEvent`:

```ts
  | InsuranceClaimSettledEvent
```

No billing handler is written (billing was not to be edited). Proposed: `billing/events/insurance-claim-settled.ts`
records a payment of `settledMinor` with a new mode (e.g. `INSURANCE`) on `billId`, noting TDS and
disallowance, so the patient's due is recomputed.

---

## 5. Other modules

Nothing new needed. Insurance uses what is already exported:

- `billingService.getBill(ctx, id)` (status, billNumber, totalMinor, patient.id). It audits the bill read, which is fine.
  A lighter `billingService.billBrief(ctx, id)` without the read audit would be nicer later.
- `ipdService.admissionBrief(ctx, id)` (admissionNumber, patientId).
- `patientsService.brief/briefs/search`.

---

## 6. `frontend/shared/config/navigation.ts`

Import `ShieldPlus`, `FileCheck2`, `FileText`, `Building2` (Building2 already imported) from `lucide-react`.
New group after "Billing" (or inside it):

```ts
  {
    label: "Insurance",
    items: [
      { href: "/insurance/preauths", label: "Pre-auths", icon: FileCheck2, description: "TPA pre-authorisations for admissions, queries and enhancements", permission: "insurance.read" },
      { href: "/insurance/claims", label: "Claims", icon: FileText, description: "Claims on final bills, their age and settlement", permission: "insurance.read" },
      { href: "/insurance/policies", label: "Patient policies", icon: ShieldPlus, description: "A patient's insurance policies", permission: "insurance.read" },
      { href: "/insurance", label: "Insurers and TPAs", icon: Building2, description: "Insurers, TPAs, corporate and scheme payers", permission: "insurance.read" },
    ],
  },
```

---

## 7. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Insurance
```

Just before `components:` (end of `paths:`):

```yaml
  /insurance/payers:
    get:
      tags: [ Insurance ]
      summary: Insurers, TPAs, corporates and schemes
      description: 'Permission: insurance.read. Search by name or code.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: kind, in: query, schema: { $ref: '#/components/schemas/InsurancePayerKind' } }
        - { name: active, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by, with a leading - for the reverse order.", schema: { type: string, enum: [ name, -name, code, -code, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/InsurancePayer' } }
    post:
      tags: [ Insurance ]
      summary: Add a payer
      description: 'Permission: insurance.masters.manage. 409 DUPLICATE_CODE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/InsurancePayerInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePayer' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '409': { $ref: '#/components/responses/Error' }
  /insurance/payers/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Insurance ]
      summary: Edit or deactivate a payer
      description: 'Permission: insurance.masters.manage. 409 DUPLICATE_CODE or a stale version.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/InsurancePayerInput'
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
                  data: { $ref: '#/components/schemas/InsurancePayer' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
  /insurance/policies:
    get:
      tags: [ Insurance ]
      summary: A patient's insurance policies
      description: 'Permission: insurance.read. Audited. The policy number is never returned, only its last 4 characters. registration is the insurance card entered at registration (patients module), for reference.'
      parameters:
        - { name: patientId, in: query, required: true, schema: { type: string, format: uuid } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data, registration ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/InsurancePolicy' } }
                  registration:
                    type: object
                    required: [ category, insurerName, corporateName ]
                    properties:
                      category: { type: string }
                      insurerName: { type: string, nullable: true }
                      corporateName: { type: string, nullable: true }
    post:
      tags: [ Insurance ]
      summary: Add a policy to a patient
      description: |
        Permission: insurance.manage. The policy number is stored encrypted with a blind index.
        422 INVALID_INSURER, INVALID_TPA. 409 DUPLICATE_POLICY.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/InsurancePolicyInput'
                - type: object
                  required: [ patientId, policyNumber ]
                  properties:
                    patientId: { type: string, format: uuid }
                    policyNumber: { type: string, minLength: 4, maxLength: 60 }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePolicy' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/policies/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Insurance ]
      summary: Edit or deactivate a policy
      description: 'Permission: insurance.manage. Leave policyNumber out to keep the stored one. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/InsurancePolicyInput'
                - type: object
                  required: [ version, isActive ]
                  properties:
                    version: { type: integer }
                    isActive: { type: boolean }
                    policyNumber: { type: string, minLength: 4, maxLength: 60 }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePolicy' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/preauths:
    get:
      tags: [ Insurance ]
      summary: Pre-authorisations
      description: 'Permission: insurance.read. Search by pre-auth number, admission number or patient. Filtered by patient, the read is audited.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/InsurancePreauthStatus' } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: sort, in: query, description: "Column to sort by, with a leading - for the reverse order.", schema: { type: string, enum: [ createdAt, -createdAt, preauthNumber, -preauthNumber, requestedMinor, -requestedMinor ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/InsurancePreauth' } }
    post:
      tags: [ Insurance ]
      summary: Draft a pre-authorisation
      description: |
        Permission: insurance.manage. Takes a PA number. The admission, if given, must be of the policy's patient.
        422 POLICY_INACTIVE, POLICY_EXPIRED, WRONG_PATIENT, ABOVE_SUM_INSURED.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ policyId, diagnosis, requestedMinor ]
              properties:
                policyId: { type: string, format: uuid }
                admissionId: { type: string, format: uuid, nullable: true }
                diagnosis: { type: string, maxLength: 300 }
                plannedProcedure: { type: string, maxLength: 300, nullable: true }
                requestedMinor: { type: integer, minimum: 1 }
      responses:
        '201':
          description: Drafted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePreauth' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/preauths/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Insurance ]
      summary: One pre-authorisation with enhancements and documents
      description: 'Permission: insurance.read. Audited.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePreauth' }
        '404': { $ref: '#/components/responses/Error' }
  /insurance/preauths/{id}/status:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Insurance ]
      summary: Submit a pre-authorisation, or record the payer's query or decision
      description: |
        Permission: insurance.manage. DRAFT -> SUBMITTED -> QUERY (and back to SUBMITTED) -> APPROVED, PARTIALLY_APPROVED or REJECTED.
        APPROVED without approvedMinor approves the amount asked for. QUERY and REJECTED need a note.
        422 INVALID_TRANSITION, NOTE_REQUIRED, AMOUNT_REQUIRED, NOT_PARTIAL, ABOVE_REQUESTED. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, status ]
              properties:
                version: { type: integer }
                status: { type: string, enum: [ SUBMITTED, QUERY, APPROVED, PARTIALLY_APPROVED, REJECTED ] }
                approvedMinor: { type: integer, minimum: 0, nullable: true }
                payerReference: { type: string, maxLength: 80, nullable: true }
                note: { type: string, maxLength: 1000, nullable: true }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePreauth' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/preauths/{id}/enhancements:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Insurance ]
      summary: Ask the payer for more on an approved pre-authorisation
      description: 'Permission: insurance.manage. 422 NOT_APPROVED, ENHANCEMENT_PENDING.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ requestedMinor, reason ]
              properties:
                requestedMinor: { type: integer, minimum: 1 }
                reason: { type: string, minLength: 3, maxLength: 500 }
      responses:
        '201':
          description: Asked
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePreauth' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/preauths/{id}/enhancements/{enhancementId}/decision:
    parameters:
      - $ref: '#/components/parameters/id'
      - { name: enhancementId, in: path, required: true, schema: { type: string, format: uuid } }
    post:
      tags: [ Insurance ]
      summary: Record the payer's decision on an enhancement
      description: 'Permission: insurance.manage. An approval adds to the approved amount of the pre-authorisation. 422 ENHANCEMENT_DECIDED, INVALID_AMOUNT.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ approved ]
              properties:
                approved: { type: boolean }
                approvedMinor: { type: integer, minimum: 0, nullable: true }
                note: { type: string, maxLength: 500, nullable: true }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePreauth' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/preauths/{id}/documents:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Insurance ]
      summary: Attach a document to a pre-authorisation (PDF, JPEG or PNG)
      description: 'Permission: insurance.manage. The file type is checked from its contents. 413 FILE_TOO_LARGE; 422 FILE_REQUIRED, UNSUPPORTED_FILE_TYPE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          multipart/form-data:
            schema:
              type: object
              required: [ title, file ]
              properties:
                title: { type: string, maxLength: 160 }
                file: { type: string, format: binary }
      responses:
        '201':
          description: Attached
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsurancePreauth' }
        '413': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/claims:
    get:
      tags: [ Insurance ]
      summary: Insurance claims, with their age in days
      description: 'Permission: insurance.read. Search by claim number, bill number or patient. open=true lists claims still waiting on the payer. Filtered by patient, the read is audited.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: status, in: query, schema: { $ref: '#/components/schemas/InsuranceClaimStatus' } }
        - { name: patientId, in: query, schema: { type: string, format: uuid } }
        - { name: open, in: query, schema: { type: string, enum: [ 'true', 'false' ] } }
        - { name: sort, in: query, description: "Column to sort by, with a leading - for the reverse order.", schema: { type: string, enum: [ submittedAt, -submittedAt, claimNumber, -claimNumber, claimedMinor, -claimedMinor ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/InsuranceClaim' } }
    post:
      tags: [ Insurance ]
      summary: Submit a claim for a final bill
      description: |
        Permission: insurance.manage. Takes a CLM number. The bill must be final and of the policy's patient; a bill is claimed once (unless the claim was rejected).
        422 BILL_NOT_FINAL, WRONG_PATIENT, ABOVE_BILL, ABOVE_SUM_INSURED, WRONG_PREAUTH, PREAUTH_NOT_APPROVED. 409 BILL_ALREADY_CLAIMED.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ billId, policyId, claimedMinor ]
              properties:
                billId: { type: string, format: uuid }
                policyId: { type: string, format: uuid }
                preauthId: { type: string, format: uuid, nullable: true }
                claimedMinor: { type: integer, minimum: 1 }
      responses:
        '201':
          description: Submitted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsuranceClaim' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/claims/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Insurance ]
      summary: One claim
      description: 'Permission: insurance.read. Audited.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsuranceClaim' }
        '404': { $ref: '#/components/responses/Error' }
  /insurance/claims/{id}/status:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Insurance ]
      summary: Record a payer query, the answer to it, or a rejection
      description: 'Permission: insurance.manage. QUERY and REJECTED need a note; SUBMITTED answers a query. 422 INVALID_TRANSITION. 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, status ]
              properties:
                version: { type: integer }
                status: { type: string, enum: [ SUBMITTED, QUERY, REJECTED ] }
                note: { type: string, maxLength: 1000, nullable: true }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsuranceClaim' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/claims/{id}/settlement:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Insurance ]
      summary: Record the payer's settlement
      description: |
        Permission: insurance.manage. Settled + TDS + disallowed may not exceed the claim; fully SETTLED when they add up to it with nothing disallowed, else PARTIALLY_SETTLED.
        Publishes InsuranceClaimSettled for billing. 422 CLAIM_CLOSED, SETTLEMENT_TOO_HIGH, INVALID_DATE. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, settledMinor, settledOn ]
              properties:
                version: { type: integer }
                settledMinor: { type: integer, minimum: 0 }
                tdsMinor: { type: integer, minimum: 0 }
                disallowedMinor: { type: integer, minimum: 0 }
                disallowanceReason: { type: string, maxLength: 500, nullable: true }
                settledOn: { type: string, format: date }
                settlementReference: { type: string, maxLength: 80, nullable: true }
      responses:
        '200':
          description: Settled
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsuranceClaim' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/claims/{id}/documents:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Insurance ]
      summary: Attach a document to a claim (PDF, JPEG or PNG)
      description: 'Permission: insurance.manage. The file type is checked from its contents. 413 FILE_TOO_LARGE; 422 FILE_REQUIRED, UNSUPPORTED_FILE_TYPE.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          multipart/form-data:
            schema:
              type: object
              required: [ title, file ]
              properties:
                title: { type: string, maxLength: 160 }
                file: { type: string, format: binary }
      responses:
        '201':
          description: Attached
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/InsuranceClaim' }
        '413': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /insurance/documents/{id}/file:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Insurance ]
      summary: Open an insurance document's file
      description: 'Permission: insurance.read. Audited. Sent with Cache-Control: private, no-store.'
      responses:
        '200':
          description: The file
          content:
            application/pdf: {}
            image/jpeg: {}
            image/png: {}
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (end of `components.schemas`):

```yaml
    InsurancePayerKind:
      type: string
      enum: [ INSURER, TPA, CORPORATE, SCHEME ]
    InsurancePreauthStatus:
      type: string
      enum: [ DRAFT, SUBMITTED, QUERY, APPROVED, PARTIALLY_APPROVED, REJECTED ]
    InsuranceClaimStatus:
      type: string
      enum: [ SUBMITTED, QUERY, SETTLED, PARTIALLY_SETTLED, REJECTED ]
    InsurancePayerInput:
      type: object
      required: [ kind, name, code ]
      properties:
        kind: { $ref: '#/components/schemas/InsurancePayerKind' }
        name: { type: string, minLength: 2, maxLength: 160 }
        code: { type: string, minLength: 2, maxLength: 20, description: 'Letters, digits, - and _; stored upper case' }
        contactName: { type: string, maxLength: 120, nullable: true }
        phone: { type: string, maxLength: 20, nullable: true }
        email: { type: string, nullable: true }
    InsurancePayer:
      type: object
      required: [ id, kind, name, code, contactName, phone, email, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        kind: { $ref: '#/components/schemas/InsurancePayerKind' }
        name: { type: string }
        code: { type: string }
        contactName: { type: string, nullable: true }
        phone: { type: string, nullable: true }
        email: { type: string, nullable: true }
        isActive: { type: boolean }
        version: { type: integer }
    InsurancePayerRef:
      type: object
      nullable: true
      required: [ id, name, code, kind ]
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        code: { type: string }
        kind: { type: string }
    InsurancePolicyInput:
      type: object
      required: [ insurerId, sumInsuredMinor, validFrom, validTo ]
      properties:
        insurerId: { type: string, format: uuid }
        tpaId: { type: string, format: uuid, nullable: true }
        memberId: { type: string, maxLength: 60, nullable: true }
        sumInsuredMinor: { type: integer, minimum: 1 }
        validFrom: { type: string, format: date }
        validTo: { type: string, format: date }
        relationship: { type: string, enum: [ SELF, SPOUSE, CHILD, PARENT, OTHER ] }
        primaryHolderName: { type: string, maxLength: 120, nullable: true }
    InsurancePolicy:
      type: object
      required: [ id, patientId, insurer, tpa, policyNumberLast4, memberId, sumInsuredMinor, validFrom, validTo, inForce, relationship, primaryHolderName, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        patientId: { type: string, format: uuid }
        insurer: { $ref: '#/components/schemas/InsurancePayerRef' }
        tpa: { $ref: '#/components/schemas/InsurancePayerRef' }
        policyNumberLast4: { type: string }
        memberId: { type: string, nullable: true }
        sumInsuredMinor: { type: integer }
        validFrom: { type: string, format: date }
        validTo: { type: string, format: date }
        inForce: { type: boolean, description: 'Active and valid today' }
        relationship: { type: string, enum: [ SELF, SPOUSE, CHILD, PARENT, OTHER ] }
        primaryHolderName: { type: string, nullable: true }
        isActive: { type: boolean }
        version: { type: integer }
    InsurancePolicyBrief:
      type: object
      required: [ id, policyNumberLast4, insurer, tpa, sumInsuredMinor ]
      properties:
        id: { type: string, format: uuid }
        policyNumberLast4: { type: string }
        insurer: { $ref: '#/components/schemas/InsurancePayerRef' }
        tpa: { $ref: '#/components/schemas/InsurancePayerRef' }
        sumInsuredMinor: { type: integer }
    InsuranceDocument:
      type: object
      required: [ id, title, fileName, mimeType, sizeBytes, createdAt ]
      properties:
        id: { type: string, format: uuid }
        title: { type: string }
        fileName: { type: string }
        mimeType: { type: string }
        sizeBytes: { type: integer }
        createdAt: { type: string, format: date-time }
    InsurancePreauth:
      type: object
      required: [ id, preauthNumber, patient, policy, admissionId, admissionNumber, diagnosis, plannedProcedure, requestedMinor, approvedMinor, status, payerReference, queryNote, decisionNote, submittedAt, decidedAt, createdAt, enhancements, documents, version ]
      properties:
        id: { type: string, format: uuid }
        preauthNumber: { type: string, example: PA-2026-000123 }
        patient: { $ref: '#/components/schemas/PatientRef' }
        policy: { $ref: '#/components/schemas/InsurancePolicyBrief' }
        admissionId: { type: string, format: uuid, nullable: true }
        admissionNumber: { type: string, nullable: true }
        diagnosis: { type: string }
        plannedProcedure: { type: string, nullable: true }
        requestedMinor: { type: integer }
        approvedMinor: { type: integer, nullable: true, description: 'Includes approved enhancements' }
        status: { $ref: '#/components/schemas/InsurancePreauthStatus' }
        payerReference: { type: string, nullable: true }
        queryNote: { type: string, nullable: true }
        decisionNote: { type: string, nullable: true }
        submittedAt: { type: string, format: date-time, nullable: true }
        decidedAt: { type: string, format: date-time, nullable: true }
        createdAt: { type: string, format: date-time }
        enhancements:
          type: array
          items:
            type: object
            required: [ id, requestedMinor, reason, status, approvedMinor, decidedAt, decisionNote, createdAt ]
            properties:
              id: { type: string, format: uuid }
              requestedMinor: { type: integer }
              reason: { type: string }
              status: { type: string, enum: [ PENDING, APPROVED, REJECTED ] }
              approvedMinor: { type: integer, nullable: true }
              decidedAt: { type: string, format: date-time, nullable: true }
              decisionNote: { type: string, nullable: true }
              createdAt: { type: string, format: date-time }
        documents: { type: array, items: { $ref: '#/components/schemas/InsuranceDocument' } }
        version: { type: integer }
    InsuranceClaim:
      type: object
      required: [ id, claimNumber, patient, policy, preauth, billId, billNumber, billTotalMinor, claimedMinor, status, submittedAt, ageDays, queryNote, settledMinor, tdsMinor, disallowedMinor, disallowanceReason, settledOn, settlementReference, rejectionReason, closedAt, documents, version ]
      properties:
        id: { type: string, format: uuid }
        claimNumber: { type: string, example: CLM-2026-000123 }
        patient: { $ref: '#/components/schemas/PatientRef' }
        policy: { $ref: '#/components/schemas/InsurancePolicyBrief' }
        preauth:
          type: object
          nullable: true
          required: [ id, preauthNumber, approvedMinor ]
          properties:
            id: { type: string, format: uuid }
            preauthNumber: { type: string }
            approvedMinor: { type: integer, nullable: true }
        billId: { type: string, format: uuid }
        billNumber: { type: string }
        billTotalMinor: { type: integer }
        claimedMinor: { type: integer }
        status: { $ref: '#/components/schemas/InsuranceClaimStatus' }
        submittedAt: { type: string, format: date-time }
        ageDays: { type: integer, description: 'Days waiting on the payer, or days it took to close' }
        queryNote: { type: string, nullable: true }
        settledMinor: { type: integer, nullable: true }
        tdsMinor: { type: integer, nullable: true }
        disallowedMinor: { type: integer, nullable: true }
        disallowanceReason: { type: string, nullable: true }
        settledOn: { type: string, format: date, nullable: true }
        settlementReference: { type: string, nullable: true }
        rejectionReason: { type: string, nullable: true }
        closedAt: { type: string, format: date-time, nullable: true }
        documents: { type: array, items: { $ref: '#/components/schemas/InsuranceDocument' } }
        version: { type: integer }
```

---

## 8. `docs/features.md`

In section 10, replace the insurance row:

```md
| Insurance / TPA: policy details, pre-authorization, claim tracking | v1 (built, `insurance` module: insurer/TPA/corporate/scheme masters, encrypted patient policies, pre-auth with query, partial approval and enhancements, claims on final bills with ageing, TDS and disallowance; billing does not yet record the settlement as a payment) | Insurance desk |
```

---

## 9. Env

None.

---

## Left for polish

- Billing handler for `InsuranceClaimSettled` (record the payer payment).
- Document removal (soft delete) and a document list per patient; uploads work and open, there is no remove endpoint yet.
- Claim and pre-auth screens do not upload documents from the UI yet (API is there).
- Pre-auth edit of a draft (diagnosis, amount) before submitting; today a wrong draft is left in DRAFT.
- Patient profile tab for policies (today a page under `/insurance/policies?patientId=`).
- Ageing buckets / summary tiles on the claim list; the list has an "Age" column and an "Open only" filter.
- Policy validity check on claims against the admission dates.

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` pass. `npx vitest run src/modules/insurance`: 12 tests pass.
  `npx tsc --noEmit`: the only errors in insurance files are the expected ones this snippet fixes
  (the `insurance.*` permission strings in `insurance.routes.ts`, ID keys `insurance_preauth` / `insurance_claim`,
  event name `InsuranceClaimSettled`).
- The OpenAPI blocks above were parsed with `yaml` after being spliced into a copy of `openapi.yaml` (16 paths, schemas, tag): valid.
  `routes.test.ts` will pass once the paths are pasted and `app.ts` mounts the routes.
- Frontend: `npx eslint features/insurance "app/(dashboard)/insurance"` is clean. `npx vitest run features/insurance`: 8 tests pass
  (schemas, and the claim settlement screen). `npx tsc --noEmit`: only `features/insurance/contract-check.ts` fails, until `npm run gen:api`.
- Route pages type `params`/`searchParams` by hand instead of `PageProps<"/insurance/...">`, since Next's route types are not regenerated
  here; swap to `PageProps` after the next `next dev`/build if you prefer.
