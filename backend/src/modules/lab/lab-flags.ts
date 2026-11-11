export type LabResultFlag = 'NORMAL' | 'L' | 'H' | 'LL' | 'HH';

export interface RangeDef {
  gender: string; // 'ANY' | 'MALE' | 'FEMALE' | 'OTHER'
  minAgeMonths: number;
  maxAgeMonths: number;
  normalLow: number | null;
  normalHigh: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
}

export interface ParameterRangeConfig {
  defaultNormalLow: number | null;
  defaultNormalHigh: number | null;
  defaultCriticalLow: number | null;
  defaultCriticalHigh: number | null;
  ranges?: RangeDef[];
}

export function ageInMonths(dateOfBirth: Date, at: Date = new Date()): number {
  let months = (at.getUTCFullYear() - dateOfBirth.getUTCFullYear()) * 12 + (at.getUTCMonth() - dateOfBirth.getUTCMonth());
  if (at.getUTCDate() < dateOfBirth.getUTCDate()) months -= 1;
  return Math.max(months, 0);
}

export function findActiveRange(
  config: ParameterRangeConfig,
  gender: string,
  ageMonths: number,
): { normalLow: number | null; normalHigh: number | null; criticalLow: number | null; criticalHigh: number | null } {
  if (config.ranges && config.ranges.length > 0) {
    // 1. Try exact gender match within age band
    const exact = config.ranges.find(
      (r) => r.gender.toUpperCase() === gender.toUpperCase() && ageMonths >= r.minAgeMonths && ageMonths <= r.maxAgeMonths,
    );
    if (exact) return exact;

    // 2. Try 'ANY' gender within age band
    const anyGender = config.ranges.find(
      (r) => (r.gender.toUpperCase() === 'ANY' || !r.gender) && ageMonths >= r.minAgeMonths && ageMonths <= r.maxAgeMonths,
    );
    if (anyGender) return anyGender;
  }

  // 3. Fallback to default parameter ranges
  return {
    normalLow: config.defaultNormalLow,
    normalHigh: config.defaultNormalHigh,
    criticalLow: config.defaultCriticalLow,
    criticalHigh: config.defaultCriticalHigh,
  };
}

export function judgeLabValue(
  value: number,
  config: ParameterRangeConfig,
  patient: { gender: string; dateOfBirth: Date },
  at: Date = new Date(),
): LabResultFlag {
  const months = ageInMonths(patient.dateOfBirth, at);
  const range = findActiveRange(config, patient.gender, months);

  const { normalLow, normalHigh, criticalLow, criticalHigh } = range;

  if (criticalLow !== null && value < criticalLow) return 'LL';
  if (criticalHigh !== null && value > criticalHigh) return 'HH';
  if (normalLow !== null && value < normalLow) return 'L';
  if (normalHigh !== null && value > normalHigh) return 'H';

  return 'NORMAL';
}

export function formatReferenceRange(range: { normalLow: number | null; normalHigh: number | null }, unit: string | null): string {
  const u = unit ? ` ${unit}` : '';
  if (range.normalLow !== null && range.normalHigh !== null) {
    return `${range.normalLow} – ${range.normalHigh}${u}`;
  }
  if (range.normalLow !== null) {
    return `≥ ${range.normalLow}${u}`;
  }
  if (range.normalHigh !== null) {
    return `≤ ${range.normalHigh}${u}`;
  }
  return '—';
}

