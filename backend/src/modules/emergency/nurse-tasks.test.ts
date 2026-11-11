import { describe, expect, it } from 'vitest';
import { currentShift, dosesDue, parseFrequency, shiftWindow, vitalsDue } from './nurse-tasks.ts';

const TZ = 'Asia/Kolkata';

describe('shifts', () => {
  it('finds the running shift, with night belonging to the evening it started', () => {
    expect(currentShift(TZ, new Date('2026-11-11T04:00:00Z'))).toEqual({ shift: 'MORNING', date: '2026-11-11' }); // 09:30
    expect(currentShift(TZ, new Date('2026-11-11T10:00:00Z'))).toEqual({ shift: 'EVENING', date: '2026-11-11' }); // 15:30
    expect(currentShift(TZ, new Date('2026-11-10T20:00:00Z'))).toEqual({ shift: 'NIGHT', date: '2026-11-10' }); // 01:30 on the 11th
  });

  it('gives the night shift from 20:00 to 08:00 the next day', () => {
    const w = shiftWindow(TZ, 'NIGHT', '2026-11-10');
    expect(w.start.toISOString()).toBe('2026-11-10T14:30:00.000Z');
    expect(w.end.toISOString()).toBe('2026-11-11T02:30:00.000Z');
  });
});

describe('frequency', () => {
  it('reads the usual ward abbreviations', () => {
    expect(parseFrequency('BD')).toEqual({ kind: 'TIMES', times: ['08:00', '20:00'] });
    expect(parseFrequency('tds')).toEqual({ kind: 'TIMES', times: ['08:00', '14:00', '20:00'] });
    expect(parseFrequency('1-0-1')).toEqual({ kind: 'TIMES', times: ['08:00', '20:00'] });
    expect(parseFrequency('Q6H')).toEqual({ kind: 'EVERY', hours: 6 });
    expect(parseFrequency('SOS')).toEqual({ kind: 'AS_NEEDED' });
    expect(parseFrequency('after lunch maybe')).toEqual({ kind: 'UNKNOWN' });
  });
});

describe('doses due', () => {
  const window = shiftWindow(TZ, 'MORNING', '2026-11-11'); // 08:00 to 14:00
  const order = (over: Record<string, unknown> = {}) => ({
    id: 'o1',
    medicine: 'Ceftriaxone',
    dose: '1 g',
    route: 'IV',
    frequency: 'Q6H',
    startDate: '2026-11-10',
    stopDate: null,
    isStopped: false,
    stoppedAt: null,
    doses: [] as { dueTime: string; status: string; notes: string | null; isEnteredInError: boolean }[],
    ...over,
  });

  it('derives the shift slots and their state from what was charted', () => {
    const now = new Date('2026-11-11T06:45:00Z'); // 12:15
    const { doses } = dosesDue(
      [order({ doses: [{ dueTime: '2026-11-11T00:35:00Z', status: 'GIVEN', notes: null, isEnteredInError: false }] })],
      TZ,
      window,
      now,
    );
    // Q6H: 06:00 (outside), 12:00 inside the morning shift. 00:35Z is 06:05, so outside too.
    expect(doses).toEqual([expect.objectContaining({ dueTime: '2026-11-11T06:30:00.000Z', state: 'DUE' })]);
  });

  it('marks charted, overdue and upcoming doses; ignores the IPD placeholder', () => {
    const now = new Date('2026-11-11T05:00:00Z'); // 10:30
    const { doses } = dosesDue(
      [
        order({
          frequency: 'TDS',
          doses: [
            { dueTime: '2026-11-11T02:30:00Z', status: 'HELD', notes: 'Initial scheduled dose', isEnteredInError: false },
          ],
        }),
        order({ id: 'o2', medicine: 'Pantoprazole', frequency: 'OD', doses: [{ dueTime: '2026-11-11T02:40:00Z', status: 'GIVEN', notes: null, isEnteredInError: false }] }),
      ],
      TZ,
      window,
      now,
    );
    expect(doses.map((d) => [d.medicine, d.state])).toEqual([
      ['Ceftriaxone', 'OVERDUE'], // 08:00, nothing charted
      ['Pantoprazole', 'GIVEN'],
    ]);
  });

  it('lists as-needed and unreadable orders separately, and skips stopped ones', () => {
    const { doses, unscheduled } = dosesDue(
      [order({ frequency: 'SOS' }), order({ id: 'o3', frequency: 'odd' }), order({ id: 'o4', isStopped: true, stoppedAt: '2026-11-10T00:00:00Z' })],
      TZ,
      window,
      new Date('2026-11-11T05:00:00Z'),
    );
    expect(doses).toEqual([]);
    expect(unscheduled.map((u) => u.reason)).toEqual(['As needed', 'Frequency not recognised: check the chart']);
  });
});

describe('vitals due', () => {
  it('is due every interval from the last reading, overdue ones first', () => {
    const window = shiftWindow(TZ, 'MORNING', '2026-11-11');
    const now = new Date('2026-11-11T04:30:00Z'); // 10:00
    const due = vitalsDue(new Date('2026-11-11T01:30:00Z'), 4, window, now); // last 07:00
    expect(due).toEqual([
      { dueTime: '2026-11-11T05:30:00.000Z', state: 'UPCOMING' }, // 11:00
    ]);
    const late = vitalsDue(new Date('2026-11-10T20:00:00Z'), 4, window, now); // last 01:30, due 05:30
    expect(late[0]).toEqual({ dueTime: '2026-11-11T00:00:00.000Z', state: 'OVERDUE' });
  });
});
