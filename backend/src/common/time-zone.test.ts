import { describe, expect, it } from 'vitest';
import { dayRangeIn, localParts, todayIn, zonedTime } from './time-zone.ts';

describe('time zones', () => {
  it("gives today's date where the hospital is", () => {
    // 20:00 UTC on 29 Oct is already 30 Oct in India.
    expect(todayIn('Asia/Kolkata', new Date('2026-10-29T20:00:00Z'))).toBe('2026-10-30');
    expect(todayIn('UTC', new Date('2026-10-29T20:00:00Z'))).toBe('2026-10-29');
  });

  it('turns a local date and time into UTC', () => {
    expect(zonedTime('Asia/Kolkata', '2026-10-30', '09:30').toISOString()).toBe('2026-10-30T04:00:00.000Z');
    expect(zonedTime('Asia/Kolkata', '2026-10-30').toISOString()).toBe('2026-10-29T18:30:00.000Z');
  });

  it('handles zones whose clocks change', () => {
    // London is UTC+1 in summer, UTC in winter (clocks went back on 25 Oct 2026).
    expect(zonedTime('Europe/London', '2026-07-01', '09:00').toISOString()).toBe('2026-07-01T08:00:00.000Z');
    expect(zonedTime('Europe/London', '2026-10-30', '09:00').toISOString()).toBe('2026-10-30T09:00:00.000Z');
  });

  it('gives the UTC range of a local day', () => {
    const { start, end } = dayRangeIn('Asia/Kolkata', '2026-10-31');
    expect(start.toISOString()).toBe('2026-10-30T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-10-31T18:30:00.000Z');
  });

  it('reads an instant back as local date and time', () => {
    expect(localParts('Asia/Kolkata', new Date('2026-10-30T04:11:00Z'))).toEqual({ day: '2026-10-30', time: '09:41' });
  });
});
