import { z } from 'zod';
import { AppError } from './errors.ts';

// Optimistic locking. Editable records carry a `version` that goes up by one on every save.
// The client sends back the version it loaded; if someone else saved in between, the save is
// refused instead of silently overwriting their change.
//
//   schema:     updateBody = z.object({ ..., version })
//   service:    const { version: expected, ...changes } = input;
//               assertVersion('patient', before, expected);
//               await repo.update(id, changes, tx, expected);
//   repository: db.x.update({ where: { id, ...versionWhere(expected) }, data: { ...data, ...bumpVersion } })
//
// The check in the service gives a clear error; the `where` makes it hold under concurrency.

export const version = z.number({ error: 'Reload the page and try again.' }).int().positive();

export const staleRecord = (entity: string, currentVersion?: number) =>
  new AppError(
    409,
    'STALE_RECORD',
    `Someone else changed this ${entity} while you were editing. Reload to see their changes, then make yours again.`,
    currentVersion === undefined ? null : { currentVersion },
  );

export function assertVersion(entity: string, row: { version: number }, expected: number) {
  if (row.version !== expected) throw staleRecord(entity, row.version);
}

export const versionWhere = (expected: number | undefined) => (expected === undefined ? {} : { version: expected });

export const bumpVersion = { version: { increment: 1 } } as const;
