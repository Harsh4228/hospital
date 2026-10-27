import type { ReactNode } from "react";

// DetailList: label / value pairs of one record (a patient's details, a staff profile), as a
// definition list. An empty value shows a dash, never blank, so "not recorded" is visible.
//
//   <DetailList>
//     <DetailRow label="Phone">98765 43210</DetailRow>
//   </DetailList>
export function DetailList({ children }: { children: ReactNode }) {
  return <dl>{children}</dl>;
}

export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-border py-2 last:border-b-0 sm:grid-cols-[160px_1fr] sm:gap-2">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd>{children || <span className="text-ink-muted">—</span>}</dd>
    </div>
  );
}
