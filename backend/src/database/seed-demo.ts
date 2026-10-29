// Sample store data for a new hospital, so the store screens have something real to work with:
// storage locations and a few suppliers. Separate from db:seed (system data), never run in
// production setups, and safe to run again: it only adds what is missing, by code and name.
//
//   npm run db:seed:demo
import { prisma } from './client.ts';

const LOCATIONS = [
  { code: 'MAIN', name: 'Main store', description: 'Central store room, ground floor' },
  { code: 'MAIN-R1', name: 'Main store, rack 1', description: 'Dressings and consumables' },
  { code: 'MAIN-R2', name: 'Main store, rack 2', description: 'Surgical instruments' },
  { code: 'LINEN', name: 'Linen room', description: 'Sheets, gowns and drapes' },
  { code: 'OT-STORE', name: 'Theatre store', description: 'Sterile stock next to the operation theatre' },
];

const SUPPLIERS = [
  {
    name: 'Apex Medical Supplies',
    contactPerson: 'Rakesh Mehta',
    phone: '9820012345',
    email: 'orders@apexmedical.example',
    gstin: '27AABCA1234F1Z5',
    address: 'Unit 12, Andheri Industrial Estate',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400093',
    paymentTermsDays: 30,
    leadTimeDays: 3,
    notes: 'Dressings, syringes, gloves. Orders before 2 pm ship the same day.',
  },
  {
    name: 'Sterling Surgicals',
    contactPerson: 'Priya Nair',
    phone: '9845067890',
    email: 'sales@sterlingsurgicals.example',
    gstin: '29AACCS5678K1Z2',
    address: '45 Peenya Phase 2',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560058',
    paymentTermsDays: 45,
    leadTimeDays: 7,
    notes: 'Surgical instruments and OT equipment. Repairs instruments too.',
  },
  {
    name: 'CleanCare Linen',
    contactPerson: 'Imran Shaikh',
    phone: '9890123456',
    email: 'hello@cleancarelinen.example',
    gstin: null,
    address: 'Plot 8, MIDC Bhosari',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411026',
    paymentTermsDays: 15,
    leadTimeDays: 2,
    notes: 'Bed linen, patient gowns, OT drapes.',
  },
];

async function main() {
  const hospital = await prisma.hospital.findFirst({ orderBy: { createdAt: 'asc' }, include: { branches: true } });
  if (!hospital) throw new Error('No hospital yet. Run npm run db:seed first.');
  const branch = hospital.branches.find((b) => b.isDefault) ?? hospital.branches[0];
  if (!branch) throw new Error('The hospital has no branch. Run npm run db:seed first.');
  const tenant = { hospitalId: hospital.id, branchId: branch.id };

  let added = 0;
  for (const location of LOCATIONS) {
    const exists = await prisma.inventoryLocation.findFirst({ where: { branchId: branch.id, code: location.code } });
    if (exists) continue;
    await prisma.inventoryLocation.create({ data: { ...tenant, ...location } });
    added++;
  }
  for (const supplier of SUPPLIERS) {
    const exists = await prisma.inventorySupplier.findFirst({ where: { hospitalId: hospital.id, name: supplier.name } });
    if (exists) continue;
    await prisma.inventorySupplier.create({ data: { ...tenant, ...supplier } });
    added++;
  }
  console.log(added ? `Added ${added} sample locations and suppliers to ${hospital.name}.` : 'Sample data already there; nothing added.');
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
