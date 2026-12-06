// Public API of the ai feature. Other features mount these panels and receive accepted drafts
// through onAccept; nothing is saved by the ai feature itself.
export { AiUsagePage } from "./components/ai-usage-page";
export { ConsultNoteDraftPanel } from "./components/consult-note-draft-panel";
export { DischargeSummaryDraftPanel } from "./components/discharge-summary-draft-panel";
export { LabExplanationDraftPanel } from "./components/lab-explanation-draft-panel";
export { useAiStatus } from "./hooks/use-ai";
export type { AiLanguage, AiStatus, ConsultNoteDraft, DischargeSummaryDraft, LabExplanationDraft } from "./types";
