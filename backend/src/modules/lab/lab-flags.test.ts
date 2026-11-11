import { describe, expect, it } from 'vitest';
import { ageInMonths, findActiveRange, formatReferenceRange, judgeLabValue, type ParameterRangeConfig } from './lab-flags.ts';

describe('lab-flags', () => {
  const hemoglobinConfig: ParameterRangeConfig = {
    defaultNormalLow: 12.0,
    defaultNormalHigh: 16.0,
    defaultCriticalLow: 7.0,
    defaultCriticalHigh: 20.0,
    ranges: [
      // Adult Male
      { gender: 'MALE', minAgeMonths: 216, maxAgeMonths: 2400, normalLow: 13.5, normalHigh: 17.5, criticalLow: 7.0, criticalHigh: 20.0 },
      // Adult Female
      { gender: 'FEMALE', minAgeMonths: 216, maxAgeMonths: 2400, normalLow: 12.0, normalHigh: 15.5, criticalLow: 7.0, criticalHigh: 20.0 },
      // Child 1-5 years
      { gender: 'ANY', minAgeMonths: 12, maxAgeMonths: 60, normalLow: 11.0, normalHigh: 14.0, criticalLow: 6.5, criticalHigh: 18.0 },
    ],
  };

  it('calculates age in months correctly', () => {
    const dob = new Date('2020-05-15T00:00:00Z');
    const at = new Date('2026-11-09T00:00:00Z');
    expect(ageInMonths(dob, at)).toBe(77); // 6 years and almost 6 months = 77 months
  });

  it('selects gender and age specific range', () => {
    // Adult Male (age 25 years = 300 months)
    const maleRange = findActiveRange(hemoglobinConfig, 'MALE', 300);
    expect(maleRange.normalLow).toBe(13.5);
    expect(maleRange.normalHigh).toBe(17.5);

    // Adult Female (age 25 years = 300 months)
    const femaleRange = findActiveRange(hemoglobinConfig, 'FEMALE', 300);
    expect(femaleRange.normalLow).toBe(12.0);
    expect(femaleRange.normalHigh).toBe(15.5);

    // Child (age 3 years = 36 months)
    const childRange = findActiveRange(hemoglobinConfig, 'FEMALE', 36);
    expect(childRange.normalLow).toBe(11.0);
    expect(childRange.normalHigh).toBe(14.0);

    // Unmatched child age 7 (84 months) falls back to defaults
    const fallbackRange = findActiveRange(hemoglobinConfig, 'OTHER', 84);
    expect(fallbackRange.normalLow).toBe(12.0);
    expect(fallbackRange.normalHigh).toBe(16.0);
  });

  it('judges values at every band edge', () => {
    const malePatient = { gender: 'MALE', dateOfBirth: new Date('1990-01-01T00:00:00Z') };
    const date = new Date('2026-01-01T00:00:00Z');

    // Normal range for Adult Male is 13.5 - 17.5, critical < 7.0 or > 20.0
    expect(judgeLabValue(14.5, hemoglobinConfig, malePatient, date)).toBe('NORMAL');
    expect(judgeLabValue(13.5, hemoglobinConfig, malePatient, date)).toBe('NORMAL');
    expect(judgeLabValue(17.5, hemoglobinConfig, malePatient, date)).toBe('NORMAL');

    // Slightly low / high
    expect(judgeLabValue(13.4, hemoglobinConfig, malePatient, date)).toBe('L');
    expect(judgeLabValue(17.6, hemoglobinConfig, malePatient, date)).toBe('H');

    // Critical low / high
    expect(judgeLabValue(6.9, hemoglobinConfig, malePatient, date)).toBe('LL');
    expect(judgeLabValue(20.1, hemoglobinConfig, malePatient, date)).toBe('HH');
  });

  it('formats reference range strings cleanly', () => {
    expect(formatReferenceRange({ normalLow: 12.0, normalHigh: 16.0 }, 'g/dL')).toBe('12 – 16 g/dL');
    expect(formatReferenceRange({ normalLow: 70, normalHigh: null }, 'mg/dL')).toBe('≥ 70 mg/dL');
    expect(formatReferenceRange({ normalLow: null, normalHigh: 140 }, 'mg/dL')).toBe('≤ 140 mg/dL');
    expect(formatReferenceRange({ normalLow: null, normalHigh: null }, null)).toBe('—');
  });
});

