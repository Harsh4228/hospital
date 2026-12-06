// Nursing shifts in hospital local time: Morning 08:00 to 14:00, Evening 14:00 to 20:00, Night
// 20:00 to 08:00. The same hours as the emergency module's nurse tasks (emergency/nurse-tasks.ts);
// that file is internal to emergency, so the few lines needed here are kept in this module.
import { localParts } from '../../common/time-zone.ts';
import type { NursingShift } from './nursing.schemas.ts';

export const SHIFT_LABELS: Record<NursingShift, string> = {
  MORNING: 'Morning 08:00 to 14:00',
  EVENING: 'Evening 14:00 to 20:00',
  NIGHT: 'Night 20:00 to 08:00',
};

export function addDays(day: string, by: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

// The shift running at an instant, and the local date it started on.
export function currentShift(timezone: string, now = new Date()): { shift: NursingShift; date: string } {
  const { day, time } = localParts(timezone, now);
  if (time >= '08:00' && time < '14:00') return { shift: 'MORNING', date: day };
  if (time >= '14:00' && time < '20:00') return { shift: 'EVENING', date: day };
  return { shift: 'NIGHT', date: time >= '20:00' ? day : addDays(day, -1) };
}

const ORDER: Record<NursingShift, number> = { MORNING: 0, EVENING: 1, NIGHT: 2 };

// True when shift a (on date a) starts after shift b (on date b).
export function isLaterShift(a: { shift: NursingShift; date: string }, b: { shift: NursingShift; date: string }) {
  return a.date > b.date || (a.date === b.date && ORDER[a.shift] > ORDER[b.shift]);
}
