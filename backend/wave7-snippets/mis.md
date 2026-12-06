# MIS module (management dashboards): entries for the shared files

The `mis` module (backend `src/modules/mis`, frontend `features/mis` and `app/(dashboard)/mis`) is
built. It is read-only and owns **no tables**: there is no `mis.prisma` and **no migration**. Every
number comes from another module's `index.ts` service (reports, billing, opd, ipd, beds, lab,
radiology, pharmacy, emergency, appointments, staff). Responses carry no patient-identifiable data
(counts, money, department, service and doctor names only), so nothing is written to the audit log.

Metrics whose source function is not exported yet come back as `null` and are listed in
`unavailable`; the screens show "Not available". Section 6 has the functions to add.

After pasting: `npm run db:seed` (syncs permissions and role bundles), `npm run gen:api` in frontend.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { misRoutes } from './modules/mis/mis.routes.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(misRoutes);
```

No events.

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'mis.read': { module: 'mis', description: 'View management dashboards: hospital KPIs, doctor performance and disease statistics (no patient data)' },
```

Default roles: add `'mis.read'` to the existing `management` role's `permissions` (after
`'reports.dues'`). `admin` gets it through `ALL_PERMISSIONS`. No new role is needed: `management`
already exists.

---

## 3. `backend/src/modules/settings/id-formats.ts`

Nothing.

## 4. `backend/src/common/events.ts`

Nothing.

---

## 5. `frontend/shared/config/navigation.ts`

Import `Gauge` from `lucide-react`. In the "Reports" group, after the Reports link:

```ts
      { href: "/mis", label: "MIS dashboard", icon: Gauge, description: "Hospital KPIs against the previous period, doctor performance, disease statistics", permission: "mis.read" },
```

---

## 6. Other modules (functions to add to their services)

All are read-only aggregates, no patient data, scoped to `ctx.user.branchId`. Each goes in the
module's `*.service.ts` object (already exported through its `index.ts`); the raw queries can live
in the repository if the owner prefers. `range` is `{ start: Date; end: Date }`, half-open
`[start, end)`. Until a function is added, MIS shows that metric as "Not available".

Each file needs `import { prisma } from '../../database/client.ts';` if it does not already have it
(all of them do through their repository; moving the query into the repository is fine).

### `backend/src/modules/billing/billing.service.ts` (in `billingService`)

```ts
  // For MIS: payments received less refunds in [start, end) (ADVANCE excluded, as in collections).
  async collectionsTotal(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const rows = await prisma.$queryRaw<{ received: bigint | null; refunded: bigint | null }[]>`
      SELECT SUM(amount_minor) FILTER (WHERE kind <> 'REFUND') AS received,
             SUM(amount_minor) FILTER (WHERE kind = 'REFUND') AS refunded
      FROM billing_payment
      WHERE branch_id = ${ctx.user.branchId}::uuid AND mode::text <> 'ADVANCE'
        AND received_at >= ${range.start} AND received_at < ${range.end}`;
    const receivedMinor = Number(rows[0]?.received ?? 0);
    const refundedMinor = Number(rows[0]?.refunded ?? 0);
    return { receivedMinor, refundedMinor, netMinor: receivedMinor - refundedMinor };
  },

  // For MIS: revenue of bills finalised in [start, end), per local day in `timezone`.
  async revenueByDay(ctx: AuthedContext, range: { start: Date; end: Date }, timezone: string) {
    const rows = await prisma.$queryRaw<{ day: string; total: bigint }[]>`
      SELECT to_char(b.finalised_at AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS day, SUM(i.total_minor)::bigint AS total
      FROM billing_bill_item i JOIN billing_bill b ON b.id = i.bill_id
      WHERE b.branch_id = ${ctx.user.branchId}::uuid AND b.status = 'FINAL' AND i.deleted_at IS NULL
        AND b.finalised_at >= ${range.start} AND b.finalised_at < ${range.end}
      GROUP BY 1`;
    return rows.map((r) => ({ day: r.day, totalMinor: Number(r.total) }));
  },
```

### `backend/src/modules/opd/opd.service.ts` (in `opdService`)

```ts
  // For MIS: visits started in [start, end), per local day in `timezone`.
  async visitsByDay(ctx: AuthedContext, range: { start: Date; end: Date }, timezone: string) {
    const rows = await prisma.$queryRaw<{ day: string; visits: bigint }[]>`
      SELECT to_char(started_at AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS day, COUNT(*)::bigint AS visits
      FROM opd_visit WHERE branch_id = ${ctx.user.branchId}::uuid AND started_at >= ${range.start} AND started_at < ${range.end}
      GROUP BY 1`;
    return rows.map((r) => ({ day: r.day, visits: Number(r.visits) }));
  },

  // For MIS: per doctor, visits started in [start, end), how many finished, and admissions advised.
  async doctorStats(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const rows = await prisma.$queryRaw<{ doctorId: string; visits: bigint; completed: bigint; advised: bigint }[]>`
      SELECT doctor_id AS "doctorId", COUNT(*)::bigint AS visits,
             COUNT(*) FILTER (WHERE status = 'COMPLETED')::bigint AS completed,
             COUNT(*) FILTER (WHERE admission_advised)::bigint AS advised
      FROM opd_visit WHERE branch_id = ${ctx.user.branchId}::uuid AND started_at >= ${range.start} AND started_at < ${range.end}
      GROUP BY doctor_id`;
    return rows.map((r) => ({ doctorId: r.doctorId, visits: Number(r.visits), completed: Number(r.completed), admissionsAdvised: Number(r.advised) }));
  },

  // For MIS: the most frequent diagnoses (trimmed, case-insensitive) of visits started in [start, end).
  async diagnosisCounts(ctx: AuthedContext, range: { start: Date; end: Date }, limit: number) {
    const rows = await prisma.$queryRaw<{ diagnosis: string; count: bigint }[]>`
      SELECT MIN(btrim(diagnosis)) AS diagnosis, COUNT(*)::bigint AS count
      FROM opd_visit
      WHERE branch_id = ${ctx.user.branchId}::uuid AND started_at >= ${range.start} AND started_at < ${range.end}
        AND diagnosis IS NOT NULL AND btrim(diagnosis) <> ''
      GROUP BY lower(btrim(diagnosis)) ORDER BY count DESC LIMIT ${limit}`;
    return rows.map((r) => ({ diagnosis: r.diagnosis, count: Number(r.count) }));
  },
```

### `backend/src/modules/ipd/ipd.service.ts` (in `ipdService`)

```ts
  // For MIS: admissions discharged in [start, end) and their average length of stay in days.
  async lengthOfStay(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const rows = await prisma.$queryRaw<{ discharges: bigint; avgDays: number | null }[]>`
      SELECT COUNT(*)::bigint AS discharges,
             AVG(EXTRACT(EPOCH FROM (discharged_at - admitted_at)) / 86400)::float8 AS "avgDays"
      FROM ipd_admission
      WHERE branch_id = ${ctx.user.branchId}::uuid AND discharged_at >= ${range.start} AND discharged_at < ${range.end}`;
    const avg = rows[0]?.avgDays;
    return { discharges: Number(rows[0]?.discharges ?? 0), averageDays: avg == null ? null : Math.round(avg * 10) / 10 };
  },

  // For MIS: the most frequent final diagnoses on discharge summaries signed in [start, end).
  async dischargeDiagnosisCounts(ctx: AuthedContext, range: { start: Date; end: Date }, limit: number) {
    const rows = await prisma.$queryRaw<{ diagnosis: string; count: bigint }[]>`
      SELECT MIN(btrim(final_diagnosis)) AS diagnosis, COUNT(*)::bigint AS count
      FROM ipd_discharge_summary
      WHERE branch_id = ${ctx.user.branchId}::uuid AND signed_at >= ${range.start} AND signed_at < ${range.end}
        AND btrim(final_diagnosis) <> ''
      GROUP BY lower(btrim(final_diagnosis)) ORDER BY count DESC LIMIT ${limit}`;
    return rows.map((r) => ({ diagnosis: r.diagnosis, count: Number(r.count) }));
  },
```

### `backend/src/modules/lab/lab.service.ts` (in `labService`)

```ts
  // For MIS: lab orders created in [start, end) and the tests on them, cancelled ones excluded.
  async testVolume(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const created = { gte: range.start, lt: range.end };
    const [orders, tests] = await Promise.all([
      prisma.labOrder.count({ where: { branchId: ctx.user.branchId, createdAt: created, status: { not: 'CANCELLED' } } }),
      prisma.labOrderItem.count({ where: { branchId: ctx.user.branchId, createdAt: created, status: { not: 'CANCELLED' } } }),
    ]);
    return { orders, tests };
  },
```

### `backend/src/modules/radiology/radiology.service.ts` (in `radiologyService`)

```ts
  // For MIS: imaging orders created in [start, end), not cancelled or deleted, by modality.
  async orderVolume(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const rows = await prisma.radiologyOrder.groupBy({
      by: ['modality'],
      where: { branchId: ctx.user.branchId, deletedAt: null, status: { not: 'CANCELLED' }, createdAt: { gte: range.start, lt: range.end } },
      _count: { _all: true },
    });
    const byModality = rows.map((r) => ({ modality: r.modality as string, count: r._count._all }));
    return { orders: byModality.reduce((sum, m) => sum + m.count, 0), byModality };
  },
```

### `backend/src/modules/emergency/emergency.service.ts` (in `emergencyService`)

```ts
  // For MIS: cases that arrived in [start, end), by triage level 1 to 5.
  async casesByTriage(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const rows = await prisma.emergencyCase.groupBy({
      by: ['triageLevel'],
      where: { branchId: ctx.user.branchId, arrivalTime: { gte: range.start, lt: range.end } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ triageLevel: r.triageLevel, count: r._count._all }));
  },
```

### `backend/src/modules/appointments/appointments.service.ts` (in `appointmentsService`)

```ts
  // For MIS: per doctor, average minutes from check-in to the start of the consultation, for
  // appointments whose consultation started in [start, end).
  async waitingTimes(ctx: AuthedContext, range: { start: Date; end: Date }) {
    const rows = await prisma.$queryRaw<{ doctorId: string; seen: bigint; avgMinutes: number | null }[]>`
      SELECT doctor_id AS "doctorId", COUNT(*)::bigint AS seen,
             AVG(EXTRACT(EPOCH FROM (started_at - checked_in_at)) / 60)::float8 AS "avgMinutes"
      FROM appointments_appointment
      WHERE branch_id = ${ctx.user.branchId}::uuid AND checked_in_at IS NOT NULL AND started_at IS NOT NULL
        AND started_at >= checked_in_at AND started_at >= ${range.start} AND started_at < ${range.end}
      GROUP BY doctor_id`;
    return rows.map((r) => ({ doctorId: r.doctorId, seen: Number(r.seen), averageWaitMinutes: r.avgMinutes == null ? null : Math.round(r.avgMinutes) }));
  },
```

Already exported and used as they are: `reportsService.revenue` and `reportsService.bedOccupancy`
(reports), `opdService.visitCounts`, `ipdService.countMovements`, `pharmacyService.salesSummary`,
`staffService.namesWithDepartment`.

---

## 7. `backend/openapi.yaml`

In `tags:` (at the end):

```yaml
  - name: MIS
```

Paths (just before `components:`):

```yaml
  /mis/dashboard:
    get:
      tags: [ MIS ]
      summary: Management dashboard for a range, with the previous period of the same length
      description: 'Permission: mis.read. Days are hospital-local, both ends included, at most 366 days. Counts and money only, no patient data. A metric whose source is not available is null and its key is listed in unavailable. Bed occupancy is now, not for the range.'
      parameters:
        - { name: from, in: query, required: true, schema: { type: string, format: date } }
        - { name: to, in: query, required: true, description: Last day included, at most 366 days after from, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MisDashboard' }
        '400': { $ref: '#/components/responses/Error' }
        '403': { $ref: '#/components/responses/Error' }

  /mis/doctors:
    get:
      tags: [ MIS ]
      summary: Doctor performance in a range
      description: 'Permission: mis.read. OPD visits, completed visits, admissions advised, average wait from check-in to consultation, and revenue of the doctor''s bills (as in the revenue report).'
      parameters:
        - { name: from, in: query, required: true, schema: { type: string, format: date } }
        - { name: to, in: query, required: true, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MisDoctorPerformance' }
        '400': { $ref: '#/components/responses/Error' }
        '403': { $ref: '#/components/responses/Error' }

  /mis/diseases:
    get:
      tags: [ MIS ]
      summary: Most frequent diagnoses in a range
      description: 'Permission: mis.read. OPD visit diagnoses and IPD discharge final diagnoses, grouped case-insensitively; a leading ICD-10 code in the text is split out. Top 50.'
      parameters:
        - { name: from, in: query, required: true, schema: { type: string, format: date } }
        - { name: to, in: query, required: true, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/MisDiseaseStats' }
        '400': { $ref: '#/components/responses/Error' }
        '403': { $ref: '#/components/responses/Error' }

```

Schemas (at the end of the file, under `components.schemas`):

```yaml
    MisMetric:
      type: object
      required: [ current, previous ]
      properties:
        current: { type: number, nullable: true, description: The range; null when not available }
        previous: { type: number, nullable: true, description: The previous period of the same length }

    MisServiceTypeRevenue:
      type: object
      required: [ category, quantity, totalMinor ]
      properties:
        category: { type: string, description: 'Bill line category (CONSULTATION, LAB_TEST, PHARMACY ...)' }
        quantity: { type: integer }
        totalMinor: { type: integer }

    MisCount:
      type: object
      required: [ key, count ]
      properties:
        key: { type: string, description: Triage level (1 to 5) or imaging modality }
        count: { type: integer }

    MisTrendDay:
      type: object
      required: [ day, revenueMinor, opdVisits ]
      properties:
        day: { type: string, format: date }
        revenueMinor: { type: integer, nullable: true }
        opdVisits: { type: integer, nullable: true }

    MisDashboard:
      type: object
      required: [ from, to, previousFrom, previousTo, metrics, bedOccupancy, revenueByDepartment, revenueByServiceType, erByTriage, imagingByModality, trend, unavailable ]
      properties:
        from: { type: string, format: date }
        to: { type: string, format: date }
        previousFrom: { type: string, format: date }
        previousTo: { type: string, format: date }
        metrics:
          type: object
          required: [ opdVisits, admissions, discharges, alosDays, revenueMinor, collectedMinor, pharmacySalesMinor, labTests, imagingStudies, erCases ]
          properties:
            opdVisits: { $ref: '#/components/schemas/MisMetric' }
            admissions: { $ref: '#/components/schemas/MisMetric' }
            discharges: { $ref: '#/components/schemas/MisMetric' }
            alosDays: { $ref: '#/components/schemas/MisMetric' }
            revenueMinor: { $ref: '#/components/schemas/MisMetric' }
            collectedMinor: { $ref: '#/components/schemas/MisMetric' }
            pharmacySalesMinor: { $ref: '#/components/schemas/MisMetric' }
            labTests: { $ref: '#/components/schemas/MisMetric' }
            imagingStudies: { $ref: '#/components/schemas/MisMetric' }
            erCases: { $ref: '#/components/schemas/MisMetric' }
        bedOccupancy:
          type: object
          required: [ totalBeds, occupiedBeds, occupancyPercent ]
          properties:
            totalBeds: { type: integer }
            occupiedBeds: { type: integer }
            occupancyPercent: { type: number }
        revenueByDepartment: { type: array, items: { $ref: '#/components/schemas/RevenueGroup' } }
        revenueByServiceType: { type: array, items: { $ref: '#/components/schemas/MisServiceTypeRevenue' } }
        erByTriage: { type: array, nullable: true, items: { $ref: '#/components/schemas/MisCount' } }
        imagingByModality: { type: array, nullable: true, items: { $ref: '#/components/schemas/MisCount' } }
        trend: { type: array, items: { $ref: '#/components/schemas/MisTrendDay' } }
        unavailable: { type: array, items: { type: string }, description: Metric keys whose source is not available }

    MisDoctorRow:
      type: object
      required: [ doctorId, name, visits, completed, admissionsAdvised, averageWaitMinutes, revenueMinor ]
      properties:
        doctorId: { type: string, format: uuid }
        name: { type: string }
        visits: { type: integer, nullable: true }
        completed: { type: integer, nullable: true }
        admissionsAdvised: { type: integer, nullable: true }
        averageWaitMinutes: { type: integer, nullable: true }
        revenueMinor: { type: integer }

    MisDoctorPerformance:
      type: object
      required: [ from, to, doctors, unavailable ]
      properties:
        from: { type: string, format: date }
        to: { type: string, format: date }
        doctors: { type: array, items: { $ref: '#/components/schemas/MisDoctorRow' } }
        unavailable: { type: array, items: { type: string } }

    MisDiseaseRow:
      type: object
      required: [ diagnosis, icdCode, opdCount, ipdCount, total ]
      properties:
        diagnosis: { type: string }
        icdCode: { type: string, nullable: true }
        opdCount: { type: integer }
        ipdCount: { type: integer }
        total: { type: integer }

    MisDiseaseStats:
      type: object
      required: [ from, to, diseases, unavailable ]
      properties:
        from: { type: string, format: date }
        to: { type: string, format: date }
        diseases: { type: array, items: { $ref: '#/components/schemas/MisDiseaseRow' } }
        unavailable: { type: array, items: { type: string } }
```

---

## 8. Docs (`docs/features.md`)

Mark the MIS / management dashboards row as built: "Built (v1): `/mis` dashboard (KPIs vs the
previous period, revenue and footfall trends, revenue by department and service type, ER by triage,
imaging by modality), doctor performance and disease statistics. Read-only, no tables, no patient
data; metrics whose source functions are not yet exported show Not available."

## 9. Env

None.

## 10. Left for polish

- Charts are plain CSS bar charts (`features/mis/components/bar-chart.tsx`) with a screen-reader
  summary, hover values and a "Show as table" view. Still to do: a shared chart component, an
  overlay comparing the previous period, and keyboard focus on each bar.
- No Excel export or print layout for MIS (reports has them).
- No saved targets (so no tables). Bed occupancy is a snapshot now, not an average over the range.
- No per-department filter; no roll-up across branches.
- No frontend screen tests (the screens are read-only); only the range schema is tested.

## 11. Verification

- Backend: `npx tsc --noEmit`: the only errors are in `mis.routes.ts`, on the `'mis.read'` permission
  string (fixed by section 2). `npx vitest run src/modules/mis`: 10 passed. No Prisma change, so
  no `prisma validate/generate` and no migration.
- Frontend: `npx tsc --noEmit`: the only errors are in `features/mis/contract-check.ts` (fixed by
  section 7 plus `npm run gen:api`). `npx eslint features/mis "app/(dashboard)/mis"`: clean.
  `npx vitest run features/mis`: 2 passed.
- The openapi blocks parse as YAML (3 paths, 9 schemas). The `routes.test.ts` check "every route is
  documented" fails for `/mis/*` until section 7 is pasted.
