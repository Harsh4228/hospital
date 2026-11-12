// TriageChip: a patient's Manchester triage level, with the number and the name together so it
// never relies on colour alone. The triage colours (and the text on them) are the same in both
// themes, because staff learn them as fixed colours; use them for nothing but triage.
//
//   <TriageChip level={2} />            "2 Very urgent"
//   <TriageChip level={2} showTarget /> "2 Very urgent · 10 min"

export const TRIAGE_LEVELS = [
  { level: 1, name: "Immediate", targetMinutes: 0, className: "bg-triage-red text-white" },
  { level: 2, name: "Very urgent", targetMinutes: 10, className: "bg-triage-orange text-black" },
  { level: 3, name: "Urgent", targetMinutes: 60, className: "bg-triage-yellow text-black" },
  { level: 4, name: "Standard", targetMinutes: 120, className: "bg-triage-green text-white" },
  { level: 5, name: "Non-urgent", targetMinutes: 240, className: "bg-triage-blue text-white" },
] as const;

export type TriageLevel = (typeof TRIAGE_LEVELS)[number]["level"];

export function triageLevel(level: number) {
  return TRIAGE_LEVELS.find((t) => t.level === level) ?? TRIAGE_LEVELS[4];
}

export function TriageChip({ level, showTarget = false }: { level: number; showTarget?: boolean }) {
  const t = triageLevel(level);
  return (
    <span className={`inline-flex items-center gap-2 rounded-sm px-2 py-0.5 text-label font-semibold whitespace-nowrap ${t.className}`}>
      <b className="font-mono font-medium">{t.level}</b>
      {t.name}
      {showTarget && <span className="font-normal">· {t.targetMinutes === 0 ? "now" : `${t.targetMinutes} min`}</span>}
    </span>
  );
}
