import { describe, expect, it } from 'vitest';
import { ageInMonths, flagVitals } from './vitals-flags.ts';

const none = { systolic: null, diastolic: null, pulse: null, respiratoryRate: null, temperatureC: null, spo2: null };
const at = new Date('2026-10-23T10:00:00Z');
const born = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('ageInMonths', () => {
  it('counts whole months', () => {
    expect(ageInMonths(born('2026-08-24'), at)).toBe(1);
    expect(ageInMonths(born('2026-08-23'), at)).toBe(2);
    expect(ageInMonths(born('1990-01-01'), at)).toBe(441);
  });
});

describe('flagVitals', () => {
  it("does not flag a toddler's normal pulse that would be high for an adult", () => {
    const toddler = flagVitals({ ...none, pulse: 130, respiratoryRate: 30 }, born('2025-01-10'), at);
    expect(toddler.band).toBe('Child 1–2 years');
    expect(toddler.pulse).toBeNull();
    expect(toddler.respiratoryRate).toBeNull();

    const adult = flagVitals({ ...none, pulse: 130, respiratoryRate: 30 }, born('1980-05-05'), at);
    expect(adult.pulse).toBe('H!');
    expect(adult.respiratoryRate).toBe('H!');
  });

  it("flags a baby's slow breathing that would be normal for an adult", () => {
    expect(flagVitals({ ...none, respiratoryRate: 18 }, born('2026-06-01'), at).respiratoryRate).toBe('L!');
  });

  it('treats any fever under 3 months as urgent', () => {
    expect(flagVitals({ ...none, temperatureC: 38.2 }, born('2026-09-01'), at).temperatureC).toBe('H!');
    expect(flagVitals({ ...none, temperatureC: 38.2 }, born('2020-09-01'), at).temperatureC).toBe('H');
  });

  it('takes the worse of systolic and diastolic for blood pressure', () => {
    expect(flagVitals({ ...none, systolic: 130, diastolic: 125 }, born('1970-01-01'), at).bp).toBe('H!');
    expect(flagVitals({ ...none, systolic: 85, diastolic: 60 }, born('1970-01-01'), at).bp).toBe('L');
  });

  it('flags low oxygen at every age', () => {
    expect(flagVitals({ ...none, spo2: 89 }, born('2015-01-01'), at).spo2).toBe('L!');
    expect(flagVitals({ ...none, spo2: 96 }, born('2015-01-01'), at).spo2).toBeNull();
  });
});
