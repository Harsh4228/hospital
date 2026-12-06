import type { IndicatorResult, SetStatus } from './cssd.schemas.ts';

// The rules of the set lifecycle, kept pure so they read in one place.
//
//   DIRTY / NEEDS_REPROCESSING / expired AVAILABLE --load--> IN_CYCLE
//   IN_CYCLE --chemical PASS and cycle ended--> AVAILABLE, sterile until end + set's sterileDays
//   AVAILABLE (in date) --issue--> ISSUED --return--> DIRTY
//   biological or chemical FAIL --> every set of that load still on it: NEEDS_REPROCESSING
//
// A set is released on its chemical indicator (the biological one takes a day or two). If the
// biological indicator then fails, sets already issued are recalled: that is a patient risk.

const DAY = 86_400_000;

type SetLike = { status: SetStatus; sterileUntil: Date | null; isActive: boolean };

export const isExpired = (s: { status: SetStatus; sterileUntil: Date | null }, now: Date) =>
  s.status === 'AVAILABLE' && (!s.sterileUntil || s.sterileUntil.getTime() <= now.getTime());

// Why a set cannot go into a load, or null if it can.
export function loadBlock(s: SetLike, now: Date): string | null {
  if (!s.isActive) return 'is not in use';
  if (s.status === 'DIRTY' || s.status === 'NEEDS_REPROCESSING') return null;
  if (s.status === 'AVAILABLE') return isExpired(s, now) ? null : 'is sterile and in date';
  if (s.status === 'ISSUED') return 'is out at a department; take it back first';
  return 'is already in a cycle';
}

// Why a set cannot be issued, with an error code, or null if it can.
export function issueBlock(s: SetLike, now: Date): { code: string; message: string } | null {
  if (!s.isActive) return { code: 'SET_INACTIVE', message: 'This set is not in use.' };
  if (s.status !== 'AVAILABLE') return { code: 'INVALID_STATUS_CHANGE', message: 'Only a sterile set on the shelf can be issued.' };
  if (isExpired(s, now)) return { code: 'SET_EXPIRED', message: 'This set is past its sterile date. Send it for sterilisation again.' };
  return null;
}

export const sterileUntil = (endedAt: Date, sterileDays: number) => new Date(endedAt.getTime() + sterileDays * DAY);

export type CycleOutcome = 'FAILED' | 'COMPLETED' | 'RELEASE' | 'WAIT';

// What a cycle's indicator results mean now.
export function cycleOutcome(chemical: IndicatorResult, biological: IndicatorResult): CycleOutcome {
  if (chemical === 'FAIL' || biological === 'FAIL') return 'FAILED';
  if (chemical === 'PASS' && biological === 'PASS') return 'COMPLETED';
  if (chemical === 'PASS') return 'RELEASE';
  return 'WAIT';
}
