import { describe, expect, it } from 'vitest';
import { zonedTime } from '../../common/time-zone.ts';
import type { BedType } from '../../database/generated/client.ts';
import { countRoomCharges, type ChargeableAssignment, type DailyTariff } from './room-charges.ts';

const TZ = 'Asia/Kolkata';
const ist = (day: string, time: string) => zonedTime(TZ, day, time);

const stay = (id: string, bedType: BedType, from: Date, to: Date | null): ChargeableAssignment => ({
  id,
  bedId: `bed-${id}`,
  from,
  to,
  bed: { code: `${bedType}-${id}`, bedType, room: { ward: { name: `${bedType} ward` } } },
});

const tariff = (id: string, bedType: BedType, dailyRateMinor: number, from: string, to: string | null = null, taxPercent = 0): DailyTariff => ({
  id,
  bedType,
  dailyRateMinor,
  taxPercent,
  effectiveFrom: new Date(`${from}T00:00:00Z`),
  effectiveTo: to ? new Date(`${to}T00:00:00Z`) : null,
});

const general = [tariff('g', 'GENERAL', 100_000, '2020-01-01')];

describe('countRoomCharges', () => {
  it('charges a minimum of one day for a stay that crosses no midnight', () => {
    const r = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-01', '10:00'), ist('2026-11-01', '18:00'))], general, TZ, new Date());
    expect(r.totalDays).toBe(1);
    expect(r.lines[0]).toMatchObject({ from: '2026-11-01', to: '2026-11-01', days: 1, amountMinor: 100_000 });
  });

  it('charges one day per midnight occupied, in the hospital time zone', () => {
    // 23:00 to 08:00 crosses one midnight: one day, not zero and not two.
    const r = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-01', '23:00'), ist('2026-11-02', '08:00'))], general, TZ, new Date());
    expect(r.totalDays).toBe(1);

    // 10:00 on the 1st to 17:30 on the 4th: midnights after the 1st, 2nd and 3rd.
    const three = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-01', '10:00'), ist('2026-11-04', '17:30'))], general, TZ, new Date());
    expect(three.totalDays).toBe(3);
    expect(three.lines[0]).toMatchObject({ from: '2026-11-01', to: '2026-11-03' });
  });

  it('counts across month and year ends, including 29 February', () => {
    const nov = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-30', '14:00'), ist('2026-12-02', '10:00'))], general, TZ, new Date());
    expect(nov.totalDays).toBe(2);
    expect(nov.lines[0]).toMatchObject({ from: '2026-11-30', to: '2026-12-01' });

    const year = countRoomCharges([stay('a', 'GENERAL', ist('2026-12-31', '20:00'), ist('2027-01-01', '09:00'))], general, TZ, new Date());
    expect(year.totalDays).toBe(1);
    expect(year.lines[0]?.from).toBe('2026-12-31');

    const leap = countRoomCharges([stay('a', 'GENERAL', ist('2028-02-28', '12:00'), ist('2028-03-01', '12:00'))], general, TZ, new Date());
    expect(leap.totalDays).toBe(2);
    expect(leap.lines[0]).toMatchObject({ from: '2028-02-28', to: '2028-02-29' });
  });

  it('counts an open stay up to the time given', () => {
    const r = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-01', '10:00'), null)], general, TZ, ist('2026-11-03', '09:00'));
    expect(r.totalDays).toBe(2);
  });

  it('uses the tariff in force on each day and splits the line where it changes', () => {
    const tariffs = [tariff('old', 'GENERAL', 100_000, '2026-01-01', '2026-11-02'), tariff('new', 'GENERAL', 150_000, '2026-11-03')];
    const r = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-01', '12:00'), ist('2026-11-05', '12:00'))], tariffs, TZ, new Date());
    expect(r.lines).toEqual([
      expect.objectContaining({ from: '2026-11-01', to: '2026-11-02', days: 2, dailyRateMinor: 100_000, amountMinor: 200_000 }),
      expect.objectContaining({ from: '2026-11-03', to: '2026-11-04', days: 2, dailyRateMinor: 150_000, amountMinor: 300_000 }),
    ]);
    expect(r.totalMinor).toBe(500_000);
  });

  it('charges each midnight for the bed held at that midnight after a transfer', () => {
    const tariffs = [...general, tariff('icu', 'ICU', 500_000, '2020-01-01')];
    const r = countRoomCharges(
      [
        stay('a', 'GENERAL', ist('2026-11-01', '12:00'), ist('2026-11-02', '15:00')),
        stay('b', 'ICU', ist('2026-11-02', '15:00'), ist('2026-11-04', '09:00')),
      ],
      tariffs,
      TZ,
      new Date(),
    );
    expect(r.lines).toEqual([
      expect.objectContaining({ bedType: 'GENERAL', days: 1, from: '2026-11-01' }),
      expect.objectContaining({ bedType: 'ICU', days: 2, from: '2026-11-02', to: '2026-11-03' }),
    ]);
    expect(r.totalMinor).toBe(100_000 + 1_000_000);
  });

  it('does not charge a bed left before any midnight', () => {
    const tariffs = [...general, tariff('icu', 'ICU', 500_000, '2020-01-01')];
    const r = countRoomCharges(
      [stay('a', 'GENERAL', ist('2026-11-01', '10:00'), ist('2026-11-01', '14:00')), stay('b', 'ICU', ist('2026-11-01', '14:00'), ist('2026-11-02', '10:00'))],
      tariffs,
      TZ,
      new Date(),
    );
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ bedType: 'ICU', days: 1 });
  });

  it('adds tax per line, rounded to the paisa, and flags days with no tariff', () => {
    const taxed = countRoomCharges([stay('a', 'GENERAL', ist('2026-11-01', '10:00'), ist('2026-11-02', '10:00'))], [tariff('t', 'GENERAL', 33_333, '2020-01-01', null, 5)], TZ, new Date());
    expect(taxed.lines[0]?.amountMinor).toBe(33_333 + 1_667);

    const none = countRoomCharges([stay('a', 'PRIVATE', ist('2026-11-01', '10:00'), ist('2026-11-02', '10:00'))], general, TZ, new Date());
    expect(none.lines[0]).toMatchObject({ tariffMissing: true, amountMinor: 0, days: 1 });
  });
});
