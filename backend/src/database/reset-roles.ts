// Writes the default role bundles from modules/auth/permissions.ts straight into the database:
// every default role gets exactly its default permissions (admin edits to those roles are undone),
// missing default roles are created, and roles an admin added by hand are left alone.
// Run the seed first so the permission catalog is in the database.
//
//   npm run db:reset-roles
import { DEFAULT_ROLES, PERMISSIONS } from '../modules/auth/permissions.ts';
import { prisma } from './client.ts';

async function main() {
  // Keep the catalog in step with the code, so every key below exists.
  for (const [key, { module, description }] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, module, description }, update: { module, description } });
  }

  const hospitals = await prisma.hospital.findMany({ select: { id: true, name: true } });
  if (hospitals.length === 0) throw new Error('No hospital yet. Run npm run db:seed first.');

  for (const hospital of hospitals) {
    for (const role of DEFAULT_ROLES) {
      const wanted = [...new Set(role.permissions)];
      await prisma.$transaction(async (tx) => {
        const existing = await tx.role.findUnique({ where: { hospitalId_key: { hospitalId: hospital.id, key: role.key } } });
        if (!existing) {
          await tx.role.create({
            data: {
              hospitalId: hospital.id,
              key: role.key,
              name: role.name,
              description: role.description,
              isSystem: role.isSystem ?? false,
              permissions: { create: wanted.map((permissionKey) => ({ permissionKey })) },
            },
          });
          console.log(`${hospital.name}: created ${role.name} with ${wanted.length} permission(s)`);
          return;
        }
        await tx.rolePermission.deleteMany({ where: { roleId: existing.id } });
        await tx.rolePermission.createMany({ data: wanted.map((permissionKey) => ({ roleId: existing.id, permissionKey })) });
        // Bump the version so any open Roles page has to reload before saving.
        await tx.role.update({
          where: { id: existing.id },
          data: { name: role.name, description: role.description, isSystem: role.isSystem ?? false, version: { increment: 1 } },
        });
        console.log(`${hospital.name}: reset ${role.name} to ${wanted.length} permission(s)`);
      });
    }
  }
  console.log('Roles reset. Users get the new permissions within a minute (or at their next login).');
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
