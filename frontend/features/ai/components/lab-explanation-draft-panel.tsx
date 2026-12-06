"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import { Field, Select, Textarea } from "@/shared/components/field";
import { useLabExplanationDraft } from "../hooks/use-ai";
import type { AiLanguage } from "../types";

import { AiDraftShell } from "./ai-draft-shell";

// A patient-friendly explanation of a verified lab report, in English or Hindi. The report screen
// mounts it; onAccept receives the reviewed text (to print or send), nothing is saved here.
export function LabExplanationDraftPanel({
  labOrderId,
  verified,
  onAccept,
  hideWhenOff,
}: {
  labOrderId: string;
  verified: boolean;
  onAccept?: (text: string, language: AiLanguage) => void;
  hideWhenOff?: boolean;
}) {
  const make = useLabExplanationDraft();
  const [language, setLanguage] = useState<AiLanguage>("en");
  const [text, setText] = useState<string | null>(null);
  return (
    <AiDraftShell
      title="Explain for the patient"
      description={verified ? "AI writes a plain-language explanation of this verified report." : "Available once the report is verified."}
      hideWhenOff={hideWhenOff}
      generateLabel="Draft explanation"
      canGenerate={verified}
      onGenerate={() => make.mutate({ labOrderId, language }, { onSuccess: (r) => setText(r.draft.explanation) })}
      pending={make.isPending}
      error={make.error?.message ?? null}
      hasDraft={text !== null}
      controls={
        <Field label="Language" htmlFor="ai-lab-language">
          <Select id="ai-lab-language" value={language} onChange={(e) => setLanguage(e.target.value as AiLanguage)}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </Select>
        </Field>
      }
    >
      {text !== null && (
        <>
          <Field label="Explanation" htmlFor="ai-lab-text">
            <Textarea id="ai-lab-text" rows={8} lang={language} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            {onAccept && <Button onClick={() => { onAccept(text, language); setText(null); }}>Use this explanation</Button>}
            <Button variant="ghost" onClick={() => setText(null)}>Discard draft</Button>
          </div>
        </>
      )}
    </AiDraftShell>
  );
}
