// Flags on vital signs, judged against ranges for the patient's age at the time of the reading.
// They only draw attention; they are not a diagnosis, and the ranges are a starting point a
// hospital's clinical team should review. 'H'/'L' are outside the usual range, 'H!'/'L!' urgent.
//
// Children's ranges follow the usual paediatric references (PALS/APLS-style bands). A child's
// normal pulse would be flagged as high against adult limits, and an adult's normal breathing
// rate as low for a baby, so adult limits are never used for children.

export type Flag = 'H' | 'L' | 'H!' | 'L!';

export interface VitalsReading {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  temperatureC: number | null;
  spo2: number | null;
}

export interface VitalsFlags {
  // The age band whose ranges were used, e.g. "Child 1–2 years".
  band: string;
  bp: Flag | null;
  pulse: Flag | null;
  respiratoryRate: Flag | null;
  temperatureC: Flag | null;
  spo2: Flag | null;
}

// [urgent low, low, high, urgent high]; null where that side is not flagged.
type Range = readonly [number | null, number | null, number | null, number | null];

interface Band {
  label: string;
  // Upper bound of the band, in months of age (exclusive).
  belowMonths: number;
  pulse: Range;
  respiratoryRate: Range;
  systolic: Range;
  diastolic: Range;
}

const BANDS: readonly Band[] = [
  { label: 'Infant under 1 year', belowMonths: 12, pulse: [80, 100, 160, 180], respiratoryRate: [20, 30, 60, 70], systolic: [60, 70, 110, null], diastolic: [null, null, 70, null] },
  { label: 'Child 1–2 years', belowMonths: 36, pulse: [70, 90, 150, 170], respiratoryRate: [16, 24, 40, 50], systolic: [70, 80, 115, null], diastolic: [null, null, 75, null] },
  { label: 'Child 3–5 years', belowMonths: 72, pulse: [60, 80, 140, 160], respiratoryRate: [14, 22, 34, 40], systolic: [70, 80, 115, null], diastolic: [null, null, 75, null] },
  { label: 'Child 6–12 years', belowMonths: 156, pulse: [55, 70, 120, 140], respiratoryRate: [12, 18, 30, 36], systolic: [75, 90, 125, 160], diastolic: [null, null, 80, 100] },
  { label: 'Teenager 13–17 years', belowMonths: 216, pulse: [45, 60, 110, 140], respiratoryRate: [8, 12, 20, 30], systolic: [80, 90, 135, 180], diastolic: [null, null, 85, 120] },
  { label: 'Adult', belowMonths: Infinity, pulse: [40, 60, 100, 130], respiratoryRate: [8, 12, 20, 30], systolic: [80, 90, 140, 180], diastolic: [null, null, 90, 120] },
];

// Whole months between a date of birth (YYYY-MM-DD or Date) and the reading.
export function ageInMonths(dateOfBirth: Date, at: Date) {
  let months = (at.getUTCFullYear() - dateOfBirth.getUTCFullYear()) * 12 + (at.getUTCMonth() - dateOfBirth.getUTCMonth());
  if (at.getUTCDate() < dateOfBirth.getUTCDate()) months -= 1;
  return Math.max(months, 0);
}

function judge(value: number | null, [urgentLow, low, high, urgentHigh]: Range): Flag | null {
  if (value === null) return null;
  if (urgentLow !== null && value < urgentLow) return 'L!';
  if (urgentHigh !== null && value >= urgentHigh) return 'H!';
  if (low !== null && value < low) return 'L';
  if (high !== null && value > high) return 'H';
  return null;
}

const rank = (flag: Flag | null) => (flag === null ? 0 : flag.endsWith('!') ? 2 : 1);

export function flagVitals(reading: VitalsReading, dateOfBirth: Date, recordedAt: Date): VitalsFlags {
  const months = ageInMonths(dateOfBirth, recordedAt);
  const band = BANDS.find((b) => months < b.belowMonths)!;

  // Blood pressure: the worse of systolic and diastolic.
  let bp: Flag | null = null;
  if (reading.systolic !== null) {
    const s = judge(reading.systolic, band.systolic);
    const d = judge(reading.diastolic, band.diastolic);
    bp = rank(d) > rank(s) ? d : s;
  }

  // Temperature is the same at every age, except that any fever under 3 months is urgent.
  let temperatureC: Flag | null = null;
  const t = reading.temperatureC;
  if (t !== null) {
    if (t >= 40 || t < 35) temperatureC = t >= 40 ? 'H!' : 'L!';
    else if (t >= 38) temperatureC = months < 3 ? 'H!' : 'H';
    else if (t < 36) temperatureC = 'L';
  }

  const spo2 = reading.spo2 === null ? null : reading.spo2 < 90 ? 'L!' : reading.spo2 < 94 ? 'L' : null;

  return {
    band: band.label,
    bp,
    pulse: judge(reading.pulse, band.pulse),
    respiratoryRate: judge(reading.respiratoryRate, band.respiratoryRate),
    temperatureC,
    spo2,
  };
}
