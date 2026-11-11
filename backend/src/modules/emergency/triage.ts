// Manchester Triage System: five levels, each with the longest a patient should wait to be seen.

export const TRIAGE_LEVELS = {
  1: { name: 'Immediate', targetMinutes: 0 },
  2: { name: 'Very urgent', targetMinutes: 10 },
  3: { name: 'Urgent', targetMinutes: 60 },
  4: { name: 'Standard', targetMinutes: 120 },
  5: { name: 'Non-urgent', targetMinutes: 240 },
} as const;

export type TriageLevel = keyof typeof TRIAGE_LEVELS;

export function triageOf(level: number) {
  return TRIAGE_LEVELS[level as TriageLevel] ?? TRIAGE_LEVELS[3];
}

type BoardCase = { triageLevel: number; arrivalTime: Date; status: string; treatmentStartedAt: Date | null };

// How long the patient has waited (to now, or to when treatment started), against the target.
// Only a patient still waiting can be past the target.
export function waitOf(c: BoardCase, now = new Date()) {
  const { name, targetMinutes } = triageOf(c.triageLevel);
  const until = c.status === 'WAITING' ? now : (c.treatmentStartedAt ?? now);
  const waitedMs = Math.max(0, until.getTime() - c.arrivalTime.getTime());
  const overdue = c.status === 'WAITING' && waitedMs > targetMinutes * 60_000;
  const overdueMinutes = overdue ? Math.floor(waitedMs / 60_000) - targetMinutes : 0;
  return {
    triageName: name,
    targetMinutes,
    waitMinutes: Math.floor(waitedMs / 60_000),
    overdue,
    // In words, so the flag never depends on colour.
    overdueText: overdue ? `Past target by ${overdueMinutes} min` : null,
  };
}

// The board order: most urgent level first, then the longest wait.
export function byTriageThenWait(a: BoardCase, b: BoardCase) {
  return a.triageLevel - b.triageLevel || a.arrivalTime.getTime() - b.arrivalTime.getTime();
}

// Which statuses a case may move to. ADMITTED goes only through the admit route (IPD).
const NEXT: Record<string, readonly string[]> = {
  WAITING: ['IN_TREATMENT', 'ADMITTED', 'DISCHARGED', 'TRANSFERRED'],
  IN_TREATMENT: ['ADMITTED', 'DISCHARGED', 'TRANSFERRED'],
  ADMITTED: [],
  DISCHARGED: [],
  TRANSFERRED: [],
};

export function canMove(from: string, to: string) {
  return NEXT[from]?.includes(to) ?? false;
}

export const isOpen = (status: string) => status === 'WAITING' || status === 'IN_TREATMENT';
