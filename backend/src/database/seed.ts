// Sets up a fresh database and keeps system data in sync. Safe to run again at any time:
// it creates what is missing and never overwrites what an admin has changed, except that
// the permission catalog and the Admin role always match the code.
//
//   npm run db:seed
import { DEFAULT_ROLES, PERMISSIONS, ALL_PERMISSIONS } from '../modules/auth/permissions.ts';
import { hashPassword, passwordPolicy } from '../modules/auth/passwords.ts';
import { ID_SEQUENCES } from '../modules/settings/id-formats.ts';
import { prisma } from './client.ts';

async function seedHospital() {
  const existing = await prisma.hospital.findFirst({ include: { branches: true } });
  if (existing) {
    const branch = existing.branches.find((b) => b.isDefault) ?? existing.branches[0];
    if (!branch) throw new Error('The hospital has no branch. Add one before seeding.');
    return { hospital: existing, branch };
  }
  // Placeholders until an admin fills in the real profile in Settings.
  const hospital = await prisma.hospital.create({
    data: {
      name: process.env.SEED_HOSPITAL_NAME ?? 'Hospita Hospital',
      addressLine1: 'Update in Settings',
      city: 'Update in Settings',
      state: 'Update in Settings',
      postalCode: '000000',
      country: process.env.SEED_COUNTRY ?? 'IN',
      phone: '0000000000',
      timezone: process.env.SEED_TIMEZONE ?? 'Asia/Kolkata',
      currency: process.env.SEED_CURRENCY ?? 'INR',
    },
  });
  const branch = await prisma.branch.create({
    data: { hospitalId: hospital.id, code: 'MAIN', name: 'Main', isDefault: true },
  });
  console.log(`Created hospital "${hospital.name}" with branch MAIN`);
  return { hospital, branch };
}

// Returns the permissions that were not in the database before this run.
async function seedPermissions(): Promise<Set<string>> {
  const before = new Set((await prisma.permission.findMany({ select: { key: true } })).map((p) => p.key));
  for (const [key, { module, description }] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, module, description }, update: { module, description } });
  }
  const removed = await prisma.permission.findMany({ where: { key: { notIn: ALL_PERMISSIONS } }, select: { key: true } });
  if (removed.length > 0) {
    const keys = removed.map((p) => p.key);
    await prisma.rolePermission.deleteMany({ where: { permissionKey: { in: keys } } });
    await prisma.permission.deleteMany({ where: { key: { in: keys } } });
    console.log(`Removed permissions no longer in the catalog: ${keys.join(', ')}`);
  }
  const added = new Set(ALL_PERMISSIONS.filter((key) => !before.has(key)));
  if (added.size > 0 && before.size > 0) console.log(`New permissions: ${[...added].join(', ')}`);
  return added;
}

async function seedRoles(hospitalId: string, newPermissions: Set<string>) {
  for (const role of DEFAULT_ROLES) {
    const existing = await prisma.role.findUnique({ where: { hospitalId_key: { hospitalId, key: role.key } } });
    if (!existing) {
      await prisma.role.create({
        data: {
          hospitalId,
          key: role.key,
          name: role.name,
          description: role.description,
          isSystem: role.isSystem ?? false,
          permissions: { create: role.permissions.map((permissionKey) => ({ permissionKey })) },
        },
      });
      console.log(`Created role ${role.name}`);
    } else {
      // System roles always get every permission. Other roles get only permissions that are new
      // to the catalog and in their default bundle, so an admin's own edits are never undone.
      const grant = existing.isSystem ? role.permissions : role.permissions.filter((key) => newPermissions.has(key));
      if (grant.length === 0) continue;
      const { count } = await prisma.rolePermission.createMany({
        data: grant.map((permissionKey) => ({ roleId: existing.id, permissionKey })),
        skipDuplicates: true,
      });
      if (count > 0) console.log(`Gave ${role.name} ${count} new permission(s)`);
    }
  }
}

async function seedIdSequences(hospitalId: string, branchId: string) {
  for (const [key, { label, prefix, resetRule, padding }] of Object.entries(ID_SEQUENCES)) {
    await prisma.idSequence.upsert({
      where: { branchId_key: { branchId, key } },
      create: { hospitalId, branchId, key, label, prefix, resetRule, padding },
      update: { label },
    });
  }
}

async function seedAdmin(hospitalId: string, branchId: string) {
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { hospitalId_key: { hospitalId, key: 'admin' } } });
  if ((await prisma.user.count({ where: { roles: { some: { roleId: adminRole.id } } } })) > 0) return;

  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('No Admin user exists yet. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env and run the seed again.');
  }
  const check = passwordPolicy.safeParse(password);
  if (!check.success) throw new Error(`SEED_ADMIN_PASSWORD: ${check.error.issues[0]?.message}`);

  await prisma.user.create({
    data: {
      hospitalId,
      branchId,
      email,
      fullName: 'Administrator',
      roles: { create: [{ roleId: adminRole.id }] },
      passwordHash: await hashPassword(password),
      // The seed password sits in .env, so it must be replaced at first login.
      mustChangePassword: true,
    },
  });
  console.log(`Created Admin user ${email}. You will be asked to change the password at first login.`);
}

async function main() {
  const { hospital, branch } = await seedHospital();
  const newPermissions = await seedPermissions();
  await seedRoles(hospital.id, newPermissions);
  await seedIdSequences(hospital.id, branch.id);
  await seedAdmin(hospital.id, branch.id);
  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
