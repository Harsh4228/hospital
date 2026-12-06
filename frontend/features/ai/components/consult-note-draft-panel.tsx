"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import { Field, Textarea } from "@/shared/components/field";
import { useConsultNoteDraft } from "../hooks/use-ai";
import { consultNoteSchema } from "../schemas/ai-schemas";
import type { ConsultNoteDraft } from "../types";
import { AiDraftShell } from "./ai-draft-shell";
import { DraftFields } from "./draft-fields";

const FIELDS: { key: keyof ConsultNoteDraft; label: string }[] = [
  { key: "complaints", label: "Complaints" },
  { key: "examination", label: "Examination" },
  { key: "diagnosis", label: "Diagnosis" },
  { key: "advice", label: "Advice" },
];

// Free-text consultation note -> suggested complaints / examination / diagnosis / advice.
// The consultation screen mounts it and copies an accepted draft into its own form.
export function ConsultNoteDraftPanel({
  patientId,
  initialText = "",
  onAccept,
  hideWhenOff,
}: {
  patientId: string | null;
  initialText?: string;
  onAccept: (draft: ConsultNoteDraft) => void;
  hideWhenOff?: boolean;
}) {
  const make = useConsultNoteDraft();
  const [text, setText] = useState(initialText);
  const [textError, setTextError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ConsultNoteDraft | null>(null);

  const generate = () => {
    const parsed = consultNoteSchema.safeParse({ text });
    if (!parsed.success) return setTextError(parsed.error.issues[0]?.message ?? "Check the note");
    setTextError(null);
    make.mutate({ text: parsed.data.text, patientId }, { onSuccess: (r) => setDraft(r.draft) });
  };

  return (
    <AiDraftShell
      title="Split note with AI"
      description="Type or paste the note; AI suggests the sections. Name and phone are not sent."
      hideWhenOff={hideWhenOff}
      generateLabel="Suggest sections"
      onGenerate={generate}
      pending={make.isPending}
      error={make.error?.message ?? null}
      hasDraft={draft !== null}
      controls={
        <Field label="Consultation note" htmlFor="ai-consult-text" error={textError ?? undefined}>
          <Textarea id="ai-consult-text" rows={5} value={text} invalid={!!textError} onChange={(e) => setText(e.target.value)} />
        </Field>
      }
    >
      {draft && (
        <>
          <DraftFields idPrefix="ai-consult" fields={FIELDS} values={draft} onChange={(k, v) => setDraft({ ...draft, [k]: v })} />
          <div className="flex gap-2">
            <Button onClick={() => { onAccept(draft); setDraft(null); }}>Use this draft</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Discard draft</Button>
          </div>
        </>
      )}
    </AiDraftShell>
  );
}
