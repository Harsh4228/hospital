// Package coverage on a bill's lines. Pure: no database, so the bill service, the package
// service and the tests all share it.
//
// A bill with a package carries a snapshot of what it includes ([{ serviceId, quantity }]) and
// until when. Lines for included services go in at zero (includedInPackage), up to the included
// quantity across the whole bill; a line that goes over is split, and the rest bills normally.

export interface PackageInclude {
  serviceId: string;
  quantity: number;
}

export interface CoverableLine {
  serviceId: string | null;
  quantity: number;
  unitPriceMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  includedInPackage?: boolean;
}

export function packageIncludesOf(value: unknown): PackageInclude[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) =>
    v && typeof v === 'object' && typeof (v as PackageInclude).serviceId === 'string' && Number.isInteger((v as PackageInclude).quantity)
      ? [{ serviceId: (v as PackageInclude).serviceId, quantity: (v as PackageInclude).quantity }]
      : [],
  );
}

// Lines as they are charged: `priced` are the lines at their normal price (from the master or
// tariff). With no package, or past its validity, every line bills normally.
export function applyPackageCoverage<L extends CoverableLine>(
  priced: L[],
  bill: { packageId: string | null; packageIncludes: unknown; packageValidUntil: Date | null },
  now = new Date(),
  // Prices `quantity` of a line at its normal price, for the part over the included quantity.
  reprice: (line: L, quantity: number) => L = (line, quantity) => scale(line, quantity),
): (L & { includedInPackage: boolean })[] {
  const active = bill.packageId !== null && (!bill.packageValidUntil || bill.packageValidUntil >= now);
  const left = new Map(active ? packageIncludesOf(bill.packageIncludes).map((i) => [i.serviceId, i.quantity]) : []);
  const out: (L & { includedInPackage: boolean })[] = [];
  for (const line of priced) {
    const remaining = line.serviceId ? (left.get(line.serviceId) ?? 0) : 0;
    if (remaining <= 0 || line.quantity <= 0) {
      out.push({ ...line, includedInPackage: false });
      continue;
    }
    const covered = Math.min(remaining, line.quantity);
    left.set(line.serviceId!, remaining - covered);
    out.push({ ...line, quantity: covered, unitPriceMinor: 0, discountMinor: 0, taxMinor: 0, totalMinor: 0, includedInPackage: true });
    if (covered < line.quantity) out.push({ ...reprice(line, line.quantity - covered), includedInPackage: false });
  }
  return out;
}

// What the package still covers once the lines already on the bill are counted.
export function remainingIncludes(includes: unknown, lines: { serviceId: string | null; quantity: number; includedInPackage: boolean }[]): PackageInclude[] {
  return packageIncludesOf(includes).map((i) => ({
    serviceId: i.serviceId,
    quantity: Math.max(0, i.quantity - lines.filter((l) => l.includedInPackage && l.serviceId === i.serviceId).reduce((sum, l) => sum + l.quantity, 0)),
  }));
}

// The same line for fewer units: discount and tax shrink in proportion.
function scale<L extends CoverableLine>(line: L, quantity: number): L {
  const gross = line.unitPriceMinor * quantity;
  const discountMinor = line.quantity > 0 ? Math.min(gross, Math.round((line.discountMinor * quantity) / line.quantity)) : 0;
  const taxMinor = line.quantity > 0 ? Math.round((line.taxMinor * quantity) / line.quantity) : 0;
  return { ...line, quantity, discountMinor, taxMinor, totalMinor: gross - discountMinor + taxMinor };
}
