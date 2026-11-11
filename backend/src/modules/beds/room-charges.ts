import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import type { BedType } from '../../database/generated/client.ts';

// Room charges from bed assignments: one day for each midnight (hospital time) the patient is in
// a bed, at the tariff in force on the day that ends at that midnight, for the bed held then.
// A stay that crosses no midnight is still one day. Pure, so the rule is tested on its own.

export interface ChargeableAssignment {
  id: string;
  bedId: string;
  from: Date;
  to: Date | null;
  bed: { code: string; bedType: BedType; room: { ward: { name: string } } };
}

export interface DailyTariff {
  id: string;
  bedType: BedType;
  dailyRateMinor: number;
  taxPercent: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface RoomChargeLine {
  bedId: string;
  bedCode: string;
  bedType: BedType;
  wardName: string;
  // First and last day charged (YYYY-MM-DD, hospital time); each day is the night that starts on it.
  from: string;
  to: string;
  days: number;
  dailyRateMinor: number;
  taxPercent: number;
  // True when no tariff was in force for that bed type on those days: the days are charged at 0.
  tariffMissing: boolean;
  amountMinor: number;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function nextDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return isoDay(d);
}

function tariffOn(tariffs: DailyTariff[], bedType: BedType, day: string) {
  return (
    tariffs
      .filter((t) => t.bedType === bedType && isoDay(t.effectiveFrom) <= day && (t.effectiveTo === null || isoDay(t.effectiveTo) >= day))
      .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0] ?? null
  );
}

// Ten years of nights is far beyond any stay; it only stops a bad date from looping for ever.
const MAX_DAYS = 3660;

export function countRoomCharges(assignments: ChargeableAssignment[], tariffs: DailyTariff[], timezone: string, through: Date) {
  if (assignments.length === 0) return { lines: [] as RoomChargeLine[], totalDays: 0, totalMinor: 0 };
  const sorted = [...assignments].sort((a, b) => a.from.getTime() - b.from.getTime());
  const allClosed = sorted.every((a) => a.to !== null);
  const end = allClosed ? new Date(Math.max(...sorted.map((a) => a.to!.getTime()))) : through;

  const charges: { day: string; assignment: ChargeableAssignment }[] = [];
  let day = todayIn(timezone, sorted[0]!.from);
  for (let i = 0; i < MAX_DAYS; i++) {
    const midnight = dayRangeIn(timezone, day).end;
    if (midnight.getTime() >= end.getTime()) break;
    const holder = sorted.find((a) => a.from.getTime() <= midnight.getTime() && (a.to === null || a.to.getTime() > midnight.getTime()));
    if (holder) charges.push({ day, assignment: holder });
    day = nextDay(day);
  }
  if (charges.length === 0) charges.push({ day: todayIn(timezone, sorted[0]!.from), assignment: sorted[0]! });

  // Consecutive days in the same bed at the same tariff make one line.
  const lines: RoomChargeLine[] = [];
  let lastKey = '';
  for (const { day: d, assignment: a } of charges) {
    const tariff = tariffOn(tariffs, a.bed.bedType, d);
    const key = `${a.id}:${tariff?.id ?? 'none'}`;
    const line = lines[lines.length - 1];
    if (line && key === lastKey) {
      line.to = d;
      line.days += 1;
    } else {
      lines.push({
        bedId: a.bedId,
        bedCode: a.bed.code,
        bedType: a.bed.bedType,
        wardName: a.bed.room.ward.name,
        from: d,
        to: d,
        days: 1,
        dailyRateMinor: tariff?.dailyRateMinor ?? 0,
        taxPercent: tariff?.taxPercent ?? 0,
        tariffMissing: tariff === null,
        amountMinor: 0,
      });
      lastKey = key;
    }
  }
  for (const line of lines) {
    const gross = line.days * line.dailyRateMinor;
    // Same rounding as a bill line: tax to the nearest paisa on the line.
    line.amountMinor = gross + Math.round((gross * line.taxPercent * 100) / 10_000);
  }
  return {
    lines,
    totalDays: lines.reduce((sum, l) => sum + l.days, 0),
    totalMinor: lines.reduce((sum, l) => sum + l.amountMinor, 0),
  };
}
