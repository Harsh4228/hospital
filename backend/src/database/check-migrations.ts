// Fails when the migrations folder is not safe to push (decision 0024):
//   1. two migration folders share a timestamp
//   2. a migration that is already on origin/main was edited, renamed or deleted
//   3. the .prisma schema and the migrations differ (a schema change without its migration, or a
//      hand edit). Replays the migrations on the shadow database (SHADOW_DATABASE_URL, an empty
//      local `hospital_shadow` database); never touches the real database.
//
//   npm run db:check
import 'dotenv/config';
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const MIGRATIONS = 'src/database/migrations';
const problems: string[] = [];

// 1. Unique timestamps.
const folders = readdirSync(MIGRATIONS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const byStamp = new Map<string, string[]>();
for (const name of folders) {
  const stamp = name.split('_')[0]!;
  if (!/^\d{14}$/.test(stamp)) problems.push(`${name}: the name does not start with a 14-digit timestamp.`);
  byStamp.set(stamp, [...(byStamp.get(stamp) ?? []), name]);
}
for (const [stamp, names] of byStamp) {
  if (names.length > 1) problems.push(`Timestamp ${stamp} is used by ${names.join(', ')}. Delete your unpushed one and run db:migrate again.`);
}

// 2. Pushed migrations are never changed. Anything other than an added file is an edit.
const git = (args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
try {
  git(['rev-parse', '--verify', '--quiet', 'origin/main']);
  const changed = git(['diff', '--name-status', 'origin/main', '--', MIGRATIONS])
    .split('\n')
    .filter((line) => line && !line.startsWith('A'));
  for (const line of changed) problems.push(`A pushed migration was changed (${line.replace(/\s+/g, ' ')}). Undo it; add a new migration instead.`);
} catch {
  console.warn('Skipped the edited-migration check: no origin/main (run git fetch).');
}

// 3. Schema and migrations agree. Exit code 0 = same, 2 = they differ, 1 = error.
if (!process.env['SHADOW_DATABASE_URL']) {
  problems.push('SHADOW_DATABASE_URL is not set (see .env.example), so the schema could not be compared with the migrations.');
} else {
  const diff = spawnSync(
    'npx',
    ['prisma', 'migrate', 'diff', '--from-migrations', MIGRATIONS, '--to-schema', 'src/database/schema', '--script', '--exit-code'],
    { encoding: 'utf8', shell: process.platform === 'win32' },
  );
  if (diff.status === 2) {
    problems.push(`The schema has changes no migration makes. Run npm run db:migrate -- --name <change>. Missing SQL:\n${diff.stdout}`);
  } else if (diff.status !== 0) {
    problems.push(`prisma migrate diff failed (does the empty hospital_shadow database exist, and is SHADOW_DATABASE_URL set?):\n${diff.stderr || diff.stdout}`);
  }
}

if (problems.length > 0) {
  console.error(problems.map((p) => `- ${p}`).join('\n'));
  process.exit(1);
}
console.log(`Migrations OK: ${folders.length} folders, schema matches.`);
