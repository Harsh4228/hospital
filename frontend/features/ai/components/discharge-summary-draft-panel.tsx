"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import { useDischargeSummaryDraft } from "../hooks/use-ai";
import type { DischargeSummaryDraft } from "../types";
import { AiDraftShell } from "./ai-draft-shell";
import { DraftFields } from "./draft-fields";

const FIELDS: { key: keyof DischargeSummaryDraft; label: string }[] = [
  { key: "finalDiagnosis", label: "Final diagnosis" },
  { key: "treatmentGiven", label: "Treatment given" },
  { key: "conditionAtDischarge", label: "Condition at discharge" },
  { key: "followUpAdvice", label: "Follow-up advice" },
  { key: "medicinesAdvice", label: "Medicines to continue" },
];

// A discharge summary drafted from the stay's notes, medication chart and verified labs. The
// discharge summary form mounts it and fills itself from an accepted draft; the doctor signs.
export function DischargeSummaryDraftPanel({ admissionId, onAccept, hideWhenOff }: { admissionId: string; onAccept: (draft: DischargeSummaryDraft) => void; hideWhenOff?: boolean }) {
  const make = useDischargeSummaryDraft();
  const [draft, setDraft] = useState<DischargeSummaryDraft | null>(null);
  return (
    <AiDraftShell
      title="Discharge summary draft"
      description="AI drafts from this stay's notes, medicines and verified lab results."
      hideWhenOff={hideWhenOff}
      generateLabel="Draft with AI"
      onGenerate={() => make.mutate(admissionId, { onSuccess: (r) => setDraft(r.draft) })}
      pending={make.isPending}
      error={make.error?.message ?? null}
      hasDraft={draft !== null}
    >
      {draft && (
        <>
          <DraftFields idPrefix="ai-discharge" fields={FIELDS} values={draft} onChange={(k, v) => setDraft({ ...draft, [k]: v })} />
          <div className="flex gap-2">
            <Button onClick={() => { onAccept(draft); setDraft(null); }}>Use this draft</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Discard draft</Button>
          </div>
        </>
      )}
    </AiDraftShell>
  );
}
