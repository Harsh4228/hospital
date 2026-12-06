# System admin module: entries for the shared files

The `sysadmin` module (backend `src/modules/sysadmin`, schema `sysadmin.prisma`, migration
`20261206580000_sysadmin`, frontend `features/sysadmin` and `app/(dashboard)/sysadmin`) is built, but
it does not edit the shared files. Paste the blocks below. Until you do, backend `tsc` fails only on
the `sysadmin.*` permission strings in `sysadmin.routes.ts`; frontend `contract-check.ts` fails until
`openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:seed` (permissions and role bundles), `npm run gen:api` in frontend.

What it does:
- `GET /sysadmin/status`: app version (package.json), Node version, uptime, server time, hospital
  time zone, database reachable + `SELECT 1` latency, last applied Prisma migration
  (`_prisma_migrations`), Redis (the API has no Redis client yet, so `configured: false`), the boolean
  outside-service switches from `env.ts` (`*_ENABLED` and `LAB_ANALYSER_IMPORT`; booleans only, never
  keys or URLs), last successful backup, last restore test, and `backups.stale` when there is no
  successful FULL/INCREMENTAL backup in the last 24 hours.
- Announcements (`sysadmin_announcement`): title, message, severity INFO|WARNING|CRITICAL, kind
  GENERAL|MAINTENANCE (a maintenance window is an announcement of kind MAINTENANCE), startsAt, endsAt
  (null = until ended), audience role keys (empty = everyone). Versioned, idempotent create, audited,
  soft-deleted. "End now" sets endsAt to now. `GET /sysadmin/announcements/active` for any logged-in
  user returns what is live now for everyone or for one of their role keys.
- Backup log (`sysadmin_backup_run`): IT records each run (when, FULL|INCREMENTAL|RESTORE_TEST,
  SUCCESS|FAILED, size MB, location, note, recorded by). Append-only, audited.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { sysadminRoutes } from './modules/sysadmin/sysadmin.routes.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(sysadminRoutes);
```

No event registrations.

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'sysadmin.read': { module: 'sysadmin', description: 'See system status (versions, database, migrations, service switches) and the backup log' },
  'sysadmin.announcements.manage': { module: 'sysadmin', description: 'Post, edit, end and delete announcements and planned-maintenance notices shown to staff' },
  'sysadmin.backups.manage': { module: 'sysadmin', description: 'Record backup runs and restore tests in the backup log' },
```

Default role bundles (`DEFAULT_ROLES`). New role, at the end of the list:

```ts
  {
    key: 'it_admin',
    name: 'IT admin',
    description: 'System status, announcements and maintenance notices, the backup log; sees users, settings and the audit log.',
    permissions: ['settings.read', 'audit.read', 'users.read', 'sysadmin.read', 'sysadmin.announcements.manage', 'sysadmin.backups.manage'],
  },
```

(`admin` gets all three through `ALL_PERMISSIONS`.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

Nothing.

## 4. `backend/src/common/events.ts`

Nothing.

## 5. Env

Nothing new. The status page only reads the existing boolean switches.

---

## 6. `frontend/shared/config/navigation.ts`

Icon import (add to the `lucide-react` import list; `Megaphone` is already imported):

```ts
  DatabaseBackup,
  Server,
```

New group, after "Staff and access" (before "HR"):

```ts
  {
    label: "System",
    items: [
      { href: "/sysadmin", label: "System status", icon: Server, description: "Versions, database, migrations, service switches and backups", permission: "sysadmin.read" },
      { href: "/sysadmin/announcements", label: "Announcements", icon: Megaphone, description: "Banners and maintenance notices shown to staff", permission: "sysadmin.announcements.manage" },
      { href: "/sysadmin/backups", label: "Backups", icon: DatabaseBackup, description: "Backup runs and restore tests recorded by IT", permission: "sysadmin.read" },
    ],
  },
```

---

## 7. Mounting the banner (`frontend/app/(dashboard)/layout.tsx`)

`shared/` must not import features, so mount the banner from the dashboard layout. The least
invasive way, with no change to `StaffShell`, is to render it at the top of the main column:

```tsx
import { SessionGate, UserMenu } from "@/features/auth";
import { NotificationBell } from "@/features/notifications";
import { ActiveAnnouncements } from "@/features/sysadmin";
import { StaffShell } from "@/shared/components/staff-shell";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionGate>
      <StaffShell userMenu={<UserMenu />} notifications={<NotificationBell />}>
        <ActiveAnnouncements />
        {children}
      </StaffShell>
    </SessionGate>
  );
}
```

`ActiveAnnouncements` renders nothing when there is nothing live, polls every minute, and lets a
user hide an INFO/WARNING banner for the browser session (CRITICAL ones stay). If `StaffShell`'s main
column treats its first child specially (it walks `main.children` for section motion), a cleaner
option later is an `announcements?: ReactNode` slot on `StaffShell`, rendered above `<main>`.

---

## 8. Other modules

Nothing new. The backend uses `usersService.get` / `usersService.names` (auth) and
`settingsService.getHospitalSummary` (settings), both already exported.

---

## 9. Docs (`docs/features.md`)

Section 13, change:

```
| Daily automated backups | v1 | IT |
```

to:

```
| Daily automated backups | v1 (partly built: backup log, last-backup and restore-test checks with a 24-hour warning on System status; the backups themselves run outside the app) | IT |
```

And add rows (section 13 or 15):

```
| System status: versions, database, migrations, service switches (`sysadmin`) | v1 (built) | IT |
| Announcements and planned-maintenance banners for staff, by role (`sysadmin`) | v1 (built) | Admin, IT |
```

---

## 10. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: System admin
```

Just before `components:` (end of `paths:`):

```yaml
  /sysadmin/status:
    get:
      tags: [ System admin ]
      summary: System status
      description: 'Permission: sysadmin.read. Versions, uptime, database reachability and latency, the last applied migration, Redis, the boolean outside-service switches (never keys or URLs) and the last backup and restore test. backups.stale is true when there is no successful backup in the last 24 hours.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/SystemStatus' }
  /sysadmin/announcements/active:
    get:
      tags: [ System admin ]
      summary: Announcements live now for me
      description: 'Any logged-in user. Live now (started, not ended) and for everyone or for one of the user''s roles. Most severe first, at most 20.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { type: array, items: { $ref: '#/components/schemas/ActiveAnnouncement' } }
  /sysadmin/announcements:
    get:
      tags: [ System admin ]
      summary: Announcements and maintenance notices
      description: 'Permission: sysadmin.announcements.manage. Search by title or message. Deleted ones are left out.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: kind, in: query, schema: { type: string, enum: [ GENERAL, MAINTENANCE ] } }
        - { name: state, in: query, schema: { type: string, enum: [ ACTIVE, SCHEDULED, ENDED ] } }
        - { name: sort, in: query, description: "Column to sort by, with a leading - for newest first. Without it the list is newest start first.", schema: { type: string, enum: [ startsAt, -startsAt, createdAt, -createdAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/Announcement' } }
    post:
      tags: [ System admin ]
      summary: Post an announcement or maintenance notice
      description: 'Permission: sysadmin.announcements.manage. endsAt must be after startsAt (400).'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AnnouncementInput' }
      responses:
        '201':
          description: Posted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Announcement' }
        '400': { $ref: '#/components/responses/ValidationError' }
  /sysadmin/announcements/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ System admin ]
      summary: One announcement
      description: 'Permission: sysadmin.announcements.manage.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Announcement' }
        '404': { $ref: '#/components/responses/Error' }
    patch:
      tags: [ System admin ]
      summary: Edit an announcement
      description: 'Permission: sysadmin.announcements.manage. 409 STALE_RECORD when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/AnnouncementInput'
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
                  data: { $ref: '#/components/schemas/Announcement' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
    delete:
      tags: [ System admin ]
      summary: Delete an announcement
      description: 'Permission: sysadmin.announcements.manage. Soft delete; the audit log keeps the record. 409 STALE_RECORD when the version is stale.'
      parameters:
        - { name: version, in: query, required: true, schema: { type: integer } }
      responses:
        '204':
          description: Deleted
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
  /sysadmin/announcements/{id}/end:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ System admin ]
      summary: End an announcement now
      description: 'Permission: sysadmin.announcements.manage. Sets endsAt to now (a scheduled one never shows). 422 ALREADY_ENDED; 409 STALE_RECORD.'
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
          description: Ended
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/Announcement' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /sysadmin/backups:
    get:
      tags: [ System admin ]
      summary: Backup log
      description: 'Permission: sysadmin.read. Search by location or note.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: type, in: query, schema: { type: string, enum: [ FULL, INCREMENTAL, RESTORE_TEST ] } }
        - { name: status, in: query, schema: { type: string, enum: [ SUCCESS, FAILED ] } }
        - { name: sort, in: query, description: "ranAt for oldest first, -ranAt for newest first (the default).", schema: { type: string, enum: [ ranAt, -ranAt ] } }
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
                      data: { type: array, items: { $ref: '#/components/schemas/BackupRun' } }
    post:
      tags: [ System admin ]
      summary: Record a backup run or restore test
      description: 'Permission: sysadmin.backups.manage. 422 INVALID_DATE when ranAt is in the future.'
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/BackupRunInput' }
      responses:
        '201':
          description: Recorded
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/BackupRun' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (under `components.schemas`):

```yaml

    SystemStatus:
      type: object
      required: [ app, serverTime, timezone, database, lastMigration, redis, switches, backups ]
      properties:
        app:
          type: object
          required: [ version, node, environment, uptimeSeconds ]
          properties:
            version: { type: string, example: 1.0.0 }
            node: { type: string, example: v24.11.0 }
            environment: { type: string, enum: [ development, test, production ] }
            uptimeSeconds: { type: integer }
        serverTime: { type: string, format: date-time }
        timezone: { type: string, example: Asia/Kolkata, description: The hospital's time zone }
        database:
          type: object
          required: [ reachable, latencyMs ]
          properties:
            reachable: { type: boolean }
            latencyMs: { type: integer, nullable: true }
        lastMigration:
          type: object
          nullable: true
          required: [ name, appliedAt ]
          properties:
            name: { type: string }
            appliedAt: { type: string, format: date-time, nullable: true }
        redis:
          type: object
          required: [ configured, reachable ]
          properties:
            configured: { type: boolean }
            reachable: { type: boolean, nullable: true, description: Null when not configured }
        switches:
          type: array
          items:
            type: object
            required: [ key, enabled ]
            properties:
              key: { type: string, example: ABDM_ENABLED }
              enabled: { type: boolean }
        backups:
          type: object
          required: [ lastSuccessful, lastRestoreTest, stale, staleAfterHours ]
          properties:
            lastSuccessful: { allOf: [ { $ref: '#/components/schemas/BackupRun' } ], nullable: true }
            lastRestoreTest: { allOf: [ { $ref: '#/components/schemas/BackupRun' } ], nullable: true }
            stale: { type: boolean, description: No successful backup within staleAfterHours }
            staleAfterHours: { type: integer, example: 24 }

    AnnouncementInput:
      type: object
      required: [ title, message, severity, startsAt ]
      properties:
        kind: { type: string, enum: [ GENERAL, MAINTENANCE ], default: GENERAL }
        title: { type: string, minLength: 2, maxLength: 120 }
        message: { type: string, minLength: 2, maxLength: 2000 }
        severity: { type: string, enum: [ INFO, WARNING, CRITICAL ] }
        startsAt: { type: string, format: date-time }
        endsAt: { type: string, format: date-time, nullable: true, description: Null shows it until ended }
        audienceRoleKeys: { type: array, items: { type: string }, maxItems: 50, description: Role keys who see it; empty for everyone }

    Announcement:
      type: object
      required: [ id, kind, title, message, severity, startsAt, endsAt, audienceRoleKeys, state, createdByName, createdAt, updatedAt, version ]
      properties:
        id: { type: string, format: uuid }
        kind: { type: string, enum: [ GENERAL, MAINTENANCE ] }
        title: { type: string }
        message: { type: string }
        severity: { type: string, enum: [ INFO, WARNING, CRITICAL ] }
        startsAt: { type: string, format: date-time }
        endsAt: { type: string, format: date-time, nullable: true }
        audienceRoleKeys: { type: array, items: { type: string } }
        state: { type: string, enum: [ SCHEDULED, ACTIVE, ENDED ] }
        createdByName: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        updatedAt: { type: string, format: date-time }
        version: { type: integer }

    ActiveAnnouncement:
      type: object
      required: [ id, kind, title, message, severity, startsAt, endsAt ]
      properties:
        id: { type: string, format: uuid }
        kind: { type: string, enum: [ GENERAL, MAINTENANCE ] }
        title: { type: string }
        message: { type: string }
        severity: { type: string, enum: [ INFO, WARNING, CRITICAL ] }
        startsAt: { type: string, format: date-time }
        endsAt: { type: string, format: date-time, nullable: true }

    BackupRunInput:
      type: object
      required: [ ranAt, type, status ]
      properties:
        ranAt: { type: string, format: date-time }
        type: { type: string, enum: [ FULL, INCREMENTAL, RESTORE_TEST ] }
        status: { type: string, enum: [ SUCCESS, FAILED ] }
        sizeMb: { type: integer, minimum: 0, nullable: true }
        location: { type: string, maxLength: 300, nullable: true }
        note: { type: string, maxLength: 1000, nullable: true }

    BackupRun:
      type: object
      required: [ id, ranAt, type, status, sizeMb, location, note, recordedBy, createdAt ]
      properties:
        id: { type: string, format: uuid }
        ranAt: { type: string, format: date-time }
        type: { type: string, enum: [ FULL, INCREMENTAL, RESTORE_TEST ] }
        status: { type: string, enum: [ SUCCESS, FAILED ] }
        sizeMb: { type: integer, nullable: true }
        location: { type: string, nullable: true }
        note: { type: string, nullable: true }
        recordedBy:
          type: object
          required: [ id, name ]
          properties:
            id: { type: string, format: uuid }
            name: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
```

---

## Verification

Ran, from `backend/`: `npx prisma validate` (valid), `npx prisma generate` (ok), `npx tsc --noEmit`
(only errors in sysadmin files are the missing `sysadmin.*` permission strings in
`sysadmin.routes.ts`, fixed by section 2), `npx vitest run src/modules/sysadmin` (14 passed). The
openapi blocks above were spliced into a copy of `openapi.yaml` in memory and parsed with `yaml`:
all 6 paths, 6 schemas and the tag resolve.

From `frontend/`: `npx tsc --noEmit` (only `features/sysadmin/contract-check.ts` fails, until the
openapi blocks are pasted and `npm run gen:api` runs), `npx eslint features/sysadmin
"app/(dashboard)/sysadmin"` (clean), `npx vitest run features/sysadmin` (3 passed, schema tests).

`src/routes.test.ts` passes for these routes once sections 1, 2 and 10 are pasted.
