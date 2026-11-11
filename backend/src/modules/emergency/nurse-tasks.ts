// Nurse tasks are derived, never typed in: doses due come from IPD medication orders (their
// frequency) and the doses already charted; vitals due come from the last reading and an interval.
import { localParts, zonedTime } from '../../common/time-zone.ts';
import type { Shift } from './emergency.schemas.ts';

// Shifts in hospital local time. Night runs past midnight into the next day.
export const SHIFT_HOURS: Record<Shift, { start: string; end: string; label: string }> = {
  MORNING: { start: '08:00', end: '14:00', label: 'Morning 08:00 to 14:00' },
  EVENING: { start: '14:00', end: '20:00', label: 'Evening 14:00 to 20:00' },
  NIGHT: { start: '20:00', end: '08:00', label: 'Night 20:00 to 08:00' },
};

// IPD has no per-admission vitals interval yet; until it does, every inpatient is due every 4 hours.
export const DEFAULT_VITALS_INTERVAL_HOURS = 4;

// A dose charted within this many minutes of a scheduled time counts for that time.
const MATCH_MINUTES = 60;
// A dose is "due now" from 30 minutes before its time, and overdue an hour after.
const DUE_BEFORE_MINUTES = 30;
const OVERDUE_AFTER_MINUTES = 60;

function nextDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function previousDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// The shift running at an instant, and the local date it started on.
export function currentShift(timezone: string, now = new Date()): { shift: Shift; date: string } {
  const { day, time } = localParts(timezone, now);
  if (time >= '08:00' && time < '14:00') return { shift: 'MORNING', date: day };
  if (time >= '14:00' && time < '20:00') return { shift: 'EVENING', date: day };
  return { shift: 'NIGHT', date: time >= '20:00' ? day : previousDay(day) };
}

export function shiftWindow(timezone: string, shift: Shift, date: string) {
  const { start, end } = SHIFT_HOURS[shift];
  return { start: zonedTime(timezone, date, start), end: zonedTime(timezone, shift === 'NIGHT' ? nextDay(date) : date, end) };
}

export type Schedule = { kind: 'TIMES'; times: string[] } | { kind: 'EVERY'; hours: number } | { kind: 'AS_NEEDED' } | { kind: 'UNKNOWN' };

const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;

// Usual Indian ward abbreviations and the 1-0-1 style, with the ward's standard clock times.
export function parseFrequency(frequency: string): Schedule {
  const f = frequency.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ');
  if (/^(STAT|SOS|PRN|AS NEEDED|WHEN REQUIRED)$/.test(f)) return { kind: 'AS_NEEDED' };
  if (/^(OD|QD|ONCE DAILY|ONCE A DAY|DAILY)$/.test(f)) return { kind: 'TIMES', times: ['08:00'] };
  if (/^(BD|BID|TWICE DAILY|TWICE A DAY)$/.test(f)) return { kind: 'TIMES', times: ['08:00', '20:00'] };
  if (/^(TDS|TID|THRICE DAILY|THREE TIMES A DAY)$/.test(f)) return { kind: 'TIMES', times: ['08:00', '14:00', '20:00'] };
  if (/^(QID|QDS|FOUR TIMES A DAY)$/.test(f)) return { kind: 'TIMES', times: ['06:00', '12:00', '18:00', '22:00'] };
  if (/^(HS|AT NIGHT|BEDTIME)$/.test(f)) return { kind: 'TIMES', times: ['22:00'] };
  const every = f.match(/^(?:Q(\d{1,2})H|EVERY (\d{1,2}) HOURS?|(\d{1,2}) HOURLY)$/);
  if (every) {
    const hours = Number(every[1] ?? every[2] ?? every[3]);
    if (hours >= 1 && hours <= 24) return { kind: 'EVERY', hours };
  }
  const pattern = f.match(/^([01])-([01])-([01])$/);
  if (pattern) {
    const times = ['08:00', '14:00', '20:00'].filter((_t, i) => pattern[i + 1] === '1');
    return times.length > 0 ? { kind: 'TIMES', times } : { kind: 'UNKNOWN' };
  }
  return { kind: 'UNKNOWN' };
}

// The scheduled instants of a frequency inside [start, end).
export function slotsIn(schedule: Schedule, timezone: string, start: Date, end: Date): Date[] {
  if (schedule.kind !== 'TIMES' && schedule.kind !== 'EVERY') return [];
  const times =
    schedule.kind === 'TIMES' ? schedule.times : Array.from({ length: Math.ceil(24 / schedule.hours) }, (_v, i) => pad(i * schedule.hours));
  const firstDay = localParts(timezone, start).day;
  const days = [previousDay(firstDay), firstDay, nextDay(firstDay)];
  const slots = days.flatMap((day) => times.map((t) => zonedTime(timezone, day, t)));
  return slots.filter((s) => s >= start && s < end).sort((a, b) => a.getTime() - b.getTime());
}

export type TaskState = 'GIVEN' | 'HELD' | 'MISSED' | 'OVERDUE' | 'DUE' | 'UPCOMING';

export function stateAt(dueTime: Date, now: Date): TaskState {
  const minutes = (now.getTime() - dueTime.getTime()) / 60_000;
  if (minutes > OVERDUE_AFTER_MINUTES) return 'OVERDUE';
  if (minutes >= -DUE_BEFORE_MINUTES) return 'DUE';
  return 'UPCOMING';
}

type Order = {
  id: string;
  medicine: string;
  dose: string;
  route: string;
  frequency: string;
  startDate: string;
  stopDate: string | null;
  isStopped: boolean;
  stoppedAt: string | null;
  doses: { dueTime: string; status: string; notes: string | null; isEnteredInError: boolean }[];
};

// IPD adds a placeholder dose (HELD, "Initial scheduled dose") when an order is made; it is not
// something a nurse charted, so it does not count as done.
const isCharted = (d: Order['doses'][number]) => !d.isEnteredInError && !(d.status === 'HELD' && d.notes === 'Initial scheduled dose');

export function dosesDue(orders: Order[], timezone: string, window: { start: Date; end: Date }, now: Date) {
  const doses: { orderId: string; medicine: string; dose: string; route: string; frequency: string; dueTime: string; state: TaskState }[] = [];
  const unscheduled: { orderId: string; medicine: string; dose: string; frequency: string; reason: string }[] = [];

  for (const o of orders) {
    const stoppedAt = o.stoppedAt ? new Date(o.stoppedAt) : null;
    if (o.isStopped && (!stoppedAt || stoppedAt <= window.start)) continue;
    const schedule = parseFrequency(o.frequency);
    if (schedule.kind === 'AS_NEEDED' || schedule.kind === 'UNKNOWN') {
      unscheduled.push({
        orderId: o.id,
        medicine: o.medicine,
        dose: o.dose,
        frequency: o.frequency,
        reason: schedule.kind === 'AS_NEEDED' ? 'As needed' : 'Frequency not recognised: check the chart',
      });
      continue;
    }
    const charted = o.doses.filter(isCharted).map((d) => ({ at: new Date(d.dueTime), status: d.status }));
    for (const slot of slotsIn(schedule, timezone, window.start, window.end)) {
      const day = localParts(timezone, slot).day;
      if (day < o.startDate || (o.stopDate && day > o.stopDate) || (stoppedAt && slot >= stoppedAt)) continue;
      const match = charted.find((d) => Math.abs(d.at.getTime() - slot.getTime()) <= MATCH_MINUTES * 60_000);
      doses.push({
        orderId: o.id,
        medicine: o.medicine,
        dose: o.dose,
        route: o.route,
        frequency: o.frequency,
        dueTime: slot.toISOString(),
        state: match ? (match.status as TaskState) : stateAt(slot, now),
      });
    }
  }
  doses.sort((a, b) => a.dueTime.localeCompare(b.dueTime) || a.medicine.localeCompare(b.medicine));
  return { doses, unscheduled };
}

// Vitals due in the shift: every interval from the last reading (or admission, if none). A reading
// already overdue before the shift started is shown first.
export function vitalsDue(lastAt: Date, intervalHours: number, window: { start: Date; end: Date }, now: Date) {
  const step = intervalHours * 3_600_000;
  const due: { dueTime: string; state: TaskState }[] = [];
  let next = new Date(lastAt.getTime() + step);
  if (next < window.start) {
    due.push({ dueTime: next.toISOString(), state: stateAt(next, now) });
    next = new Date(Math.max(now.getTime(), window.start.getTime()) + step);
  }
  for (; next < window.end; next = new Date(next.getTime() + step)) {
    due.push({ dueTime: next.toISOString(), state: stateAt(next, now) });
  }
  return due;
}
