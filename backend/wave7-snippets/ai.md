# AI helpers module: entries for the shared files

The `ai` module (backend `src/modules/ai`, schema `ai.prisma`, migration `20261206590000_ai`,
frontend `features/ai` and `app/(dashboard)/ai`) is built, but it does not edit the shared files.
Paste the blocks below. Until you do, backend `tsc` fails only on the `ai.use` / `ai.usage.read`
permission strings in `ai.routes.ts`; frontend `contract-check.ts` fails until `openapi.yaml` has the
schemas and `npm run gen:api` is run.

After pasting: `npm run db:seed` (permissions and role bundles), `npm run gen:api` in frontend.

How it works (decision 0021): every AI endpoint returns `409 AI_FEATURES_OFF` unless
`AI_FEATURES_ENABLED=true` **and** `ANTHROPIC_API_KEY` is set; the check runs before any patient data
is gathered. `GET /ai/status` tells screens whether to show AI buttons. One driver function
(`aiProvider.complete`, `ai.provider.ts`): `anthropic` (fetch to the Claude Messages API, 90 s timeout,
structured JSON output) or `fake` (tests). Prompts carry age, sex and clinical facts only (no name,
phone, address, MRN or ID numbers; phone/Aadhaar-like digit runs are scrubbed from free text).
Answers are drafts returned to the caller; nothing is written to a clinical record. Each use writes one
`ai_request_log` row (feature, user, patient, source id, model, status, error code, token counts,
latency; never the content) and one audit row with `patientId`. Nothing is logged.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { aiRoutes } from './modules/ai/ai.routes.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(aiRoutes);
```

No event registrations.

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'ai.use': { module: 'ai', description: 'Ask the AI helpers for drafts (discharge summary, consultation note sections, patient lab explanation); only when AI helpers are on' },
  'ai.usage.read': { module: 'ai', description: 'See the AI request log and usage counts (no prompts or drafts are stored)' },
```

Default role bundles (`DEFAULT_ROLES`), add to the existing role:

- `doctor`: `'ai.use'`

(`admin` gets both through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

Nothing.

## 4. `backend/src/common/events.ts`

Nothing.

---

## 5. Env (`backend/src/config/env.ts` and `backend/.env.example`)

`AI_FEATURES_ENABLED` and `ANTHROPIC_API_KEY` already exist. Add the model, right after
`ANTHROPIC_API_KEY` in `envSchema`:

```ts
  // The Claude model the AI helpers use.
  AI_MODEL: z.string().min(1).default('claude-opus-5-5'),
```

`.env.example`, after `ANTHROPIC_API_KEY=`:

```
# Claude model for the AI helpers.
AI_MODEL=claude-opus-5-5
```

(`ai.provider.ts` reads `env.AI_MODEL` through a cast and falls back to `claude-opus-5-5`, so it works
before this is pasted. Once pasted, the cast in `aiModel()` can become `env.AI_MODEL`.)

---

## 6. `frontend/shared/config/navigation.ts`

Icon import (add to the `lucide-react` import list):

```ts
  Sparkles,
```

In the `Reports` group's `items` (after the existing items):

```ts
      { href: "/ai", label: "AI usage", icon: Sparkles, description: "Uses of the AI helpers per day, tokens and failures", permission: "ai.usage.read" },
```

---

## 7. Other modules (mounting the panels, optional)

No new exports are needed: the backend uses only what `ipd`, `opd`, `lab`, `patients` and `settings`
already export (`ipdService.getAdmission/listNotes/listMedications`, `labService.listOrders/getOrder`,
`patientsService.brief`, `settingsService.getHospitalSummary`). Those calls write their own read
audits with `patientId`.

The frontend exports three panels from `@/features/ai` for other features' screens (each hides
itself without `ai.use` and shows "AI helpers are off" when off, or nothing with `hideWhenOff`):

- `<DischargeSummaryDraftPanel admissionId={id} onAccept={(d) => /* fill finalDiagnosis, treatmentGiven, conditionAtDischarge, followUpAdvice, medicinesAdvice */} />` in the IPD discharge summary form.
- `<ConsultNoteDraftPanel patientId={visit.patientId} onAccept={(d) => /* fill complaints, examination, diagnosis, advice */} />` on the OPD consultation screen.
- `<LabExplanationDraftPanel labOrderId={order.id} verified={order.status === "VERIFIED"} onAccept={(text, lang) => ...} />` on the lab report screen.

Mount them from the page (composition through props/slots) or the owning feature, so `ai` does not
import ipd/opd/lab (no cycle). Not mounted yet: that edits other features.

---

## 8. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: AI
```

Just before `components:` (end of `paths:`):

```yaml
  /ai/status:
    get:
      tags: [ AI ]
      summary: Whether the AI helpers are on
      description: 'Any logged-in user. Screens hide their AI buttons while enabled is false. reason says why it is off; the key is never returned.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AiStatus' }
  /ai/drafts/discharge-summary:
    post:
      tags: [ AI ]
      summary: Draft a discharge summary for an admission
      description: |
        Permission: ai.use.
        Gathers the admission, its notes (not those entered in error), medication chart and verified lab results, and sends age, sex and those facts (no name, phone, MRN or ID numbers) to the AI service. Returns a draft only: nothing is saved to the admission. The use is logged (counts, no content) and audited with patientId.
        409 AI_FEATURES_OFF when AI helpers are off (nothing is sent). 502 AI_PROVIDER_ERROR / AI_PROVIDER_AUTH, 503 AI_BUSY, 504 AI_TIMEOUT, 422 AI_DECLINED.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ admissionId ]
              properties:
                admissionId: { type: string, format: uuid }
      responses:
        '200':
          description: Draft for the doctor to review
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data:
                    type: object
                    required: [ draft, model, isDraft ]
                    properties:
                      draft: { $ref: '#/components/schemas/AiDischargeSummaryDraft' }
                      model: { type: string }
                      isDraft: { type: boolean, enum: [ true ] }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
        '502': { $ref: '#/components/responses/Error' }
        '503': { $ref: '#/components/responses/Error' }
        '504': { $ref: '#/components/responses/Error' }
  /ai/drafts/consult-note:
    post:
      tags: [ AI ]
      summary: Split a free-text consultation note into sections
      description: |
        Permission: ai.use.
        Suggests complaints, examination, diagnosis and advice from the note. With patientId, the patient's age and sex are added (never the name). Phone and ID-like numbers in the text are removed before sending. Returns a draft only. 409 AI_FEATURES_OFF when AI helpers are off; other errors as for the discharge summary draft.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ text ]
              properties:
                text: { type: string, minLength: 10, maxLength: 8000 }
                patientId: { type: string, format: uuid, nullable: true }
      responses:
        '200':
          description: Draft for the doctor to review
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data:
                    type: object
                    required: [ draft, model, isDraft ]
                    properties:
                      draft: { $ref: '#/components/schemas/AiConsultNoteDraft' }
                      model: { type: string }
                      isDraft: { type: boolean, enum: [ true ] }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
        '502': { $ref: '#/components/responses/Error' }
        '503': { $ref: '#/components/responses/Error' }
        '504': { $ref: '#/components/responses/Error' }
  /ai/drafts/lab-explanation:
    post:
      tags: [ AI ]
      summary: Explain a verified lab report for the patient
      description: |
        Permission: ai.use.
        A plain-language explanation of a verified lab order in English (en) or Hindi (hi), from the results, reference ranges, flags, age and sex. Returns a draft only. 422 LAB_NOT_VERIFIED when the report is not verified. 409 AI_FEATURES_OFF when AI helpers are off; other errors as for the discharge summary draft.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ labOrderId ]
              properties:
                labOrderId: { type: string, format: uuid }
                language: { type: string, enum: [ en, hi ], default: en }
      responses:
        '200':
          description: Draft for the clinician to review
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data:
                    type: object
                    required: [ draft, model, isDraft ]
                    properties:
                      draft: { $ref: '#/components/schemas/AiLabExplanationDraft' }
                      model: { type: string }
                      isDraft: { type: boolean, enum: [ true ] }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
        '502': { $ref: '#/components/responses/Error' }
        '503': { $ref: '#/components/responses/Error' }
        '504': { $ref: '#/components/responses/Error' }
  /ai/requests:
    get:
      tags: [ AI ]
      summary: AI request log
      description: 'Permission: ai.usage.read. Newest first. One row per use: feature, user, patient, model, status, token counts, latency. Prompts and drafts are never stored.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - { name: feature, in: query, schema: { $ref: '#/components/schemas/AiFeature' } }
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
                    required: [ data ]
                    properties:
                      data: { type: array, items: { $ref: '#/components/schemas/AiRequestLog' } }
        '400': { $ref: '#/components/responses/ValidationError' }
  /ai/usage:
    get:
      tags: [ AI ]
      summary: AI uses per feature and day
      description: 'Permission: ai.usage.read. Days in the hospital time zone; the last 30 days when no range is given. 422 INVALID_RANGE when from is after to.'
      parameters:
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AiUsage' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (under `components: schemas:`):

```yaml
    AiFeature:
      type: string
      enum: [ DISCHARGE_SUMMARY, CONSULT_NOTE, LAB_EXPLANATION ]

    AiStatus:
      type: object
      required: [ enabled, reason, model ]
      properties:
        enabled: { type: boolean }
        reason: { type: string, nullable: true }
        model: { type: string, nullable: true }

    AiDischargeSummaryDraft:
      type: object
      required: [ finalDiagnosis, treatmentGiven, conditionAtDischarge, followUpAdvice, medicinesAdvice ]
      properties:
        finalDiagnosis: { type: string }
        treatmentGiven: { type: string }
        conditionAtDischarge: { type: string }
        followUpAdvice: { type: string }
        medicinesAdvice: { type: string }

    AiConsultNoteDraft:
      type: object
      required: [ complaints, examination, diagnosis, advice ]
      properties:
        complaints: { type: string }
        examination: { type: string }
        diagnosis: { type: string }
        advice: { type: string }

    AiLabExplanationDraft:
      type: object
      required: [ explanation, language ]
      properties:
        explanation: { type: string }
        language: { type: string, enum: [ en, hi ] }

    AiRequestLog:
      type: object
      required: [ id, feature, userId, patientId, sourceId, model, status, errorCode, inputTokens, outputTokens, latencyMs, createdAt ]
      properties:
        id: { type: string, format: uuid }
        feature: { $ref: '#/components/schemas/AiFeature' }
        userId: { type: string, format: uuid }
        patientId: { type: string, format: uuid, nullable: true }
        sourceId: { type: string, format: uuid, nullable: true }
        model: { type: string }
        status: { type: string, enum: [ SUCCEEDED, FAILED ] }
        errorCode: { type: string, nullable: true }
        inputTokens: { type: integer, nullable: true }
        outputTokens: { type: integer, nullable: true }
        latencyMs: { type: integer }
        createdAt: { type: string, format: date-time }

    AiUsageRow:
      type: object
      required: [ feature, count, failed, inputTokens, outputTokens ]
      properties:
        day: { type: string, format: date, description: Absent in totals }
        feature: { $ref: '#/components/schemas/AiFeature' }
        count: { type: integer }
        failed: { type: integer }
        inputTokens: { type: integer }
        outputTokens: { type: integer }

    AiUsage:
      type: object
      required: [ from, to, totals, days ]
      properties:
        from: { type: string, format: date }
        to: { type: string, format: date }
        totals: { type: array, items: { $ref: '#/components/schemas/AiUsageRow' } }
        days: { type: array, items: { $ref: '#/components/schemas/AiUsageRow' } }
```

---

## 9. Docs

`docs/features.md` has no AI row yet. Add one (to the section for clinical tools, or a new
"AI helpers" section):

| Feature | Priority | Main users |
|---|---|---|
| AI helpers behind `AI_FEATURES_ENABLED` (off by default): discharge summary draft, consultation note split into sections, patient-friendly lab report explanation (English/Hindi); drafts only, minimum patient data, usage log | v1 (built, `ai` module: drafts are never saved by AI; ai_request_log keeps counts, not content; panels exported for IPD/OPD/lab screens) | Doctors, admin |

Decision record draft (unnumbered), since what leaves the hospital is hard to reverse:

> **AI helpers send minimum data and return drafts only.** Prompts carry age, sex and clinical facts
> (no name, phone, address, MRN, ID numbers; phone/ID-like digit runs scrubbed from typed text).
> Answers are drafts the clinician edits and accepts into the owning module's form; the AI module never
> writes a clinical record. Prompts and answers are neither logged nor stored; `ai_request_log` keeps
> feature, user, patient, token counts, status and latency. Model from `AI_MODEL`
> (default `claude-opus-5-5`), via fetch to the Messages API with no SDK dependency.

---

## Left for polish

- Mount the three panels on the IPD discharge summary form, OPD consultation screen and lab report
  screen (needs edits in those features or pages).
- Show user names (not ids) in the request log (`usersService.names`).
- Sort on the request log; usage chart instead of a per-day table.
- Rate limiting per user; a retry with backoff on `AI_BUSY`.
- Refusal fallback model and prompt caching.
- Screen test for the usage page (read-only, so not required by the brief).

---

## Verification

- Backend: `npx prisma validate` and `npx prisma generate` passed. `npx tsc --noEmit`: the only errors in
  `src/modules/ai` are the 5 `ai.use` / `ai.usage.read` route permission strings (section 2).
  `npx vitest run src/modules/ai`: 10 tests pass (switch off: 409 and no fetch, no data gathered, no log;
  on without key stays off; switch on with the fake driver; failed use logged; Hindi lab explanation and
  LAB_NOT_VERIFIED; minimum data: no name, phone, MRN or Aadhaar-like number in any prompt; usage totals).
- Frontend: `npx tsc --noEmit`: only `features/ai/contract-check.ts` errors (until openapi + gen:api).
  `npx eslint features/ai "app/(dashboard)/ai"` clean. `npx vitest run features/ai`: 4 tests pass.
- `backend/src/routes.test.ts` ("every route is documented") passes only after section 8 is pasted.
