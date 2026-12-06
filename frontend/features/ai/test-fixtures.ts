// Test data for the ai feature's tests, shaped like the API's responses.
import type { AiStatus, ConsultNoteDraft } from "./types";

export const statusOn: AiStatus = { enabled: true, reason: null, model: "claude-opus-5-5" };
export const statusOff: AiStatus = { enabled: false, reason: "AI_FEATURES_ENABLED is off", model: null };

export const consultDraft: ConsultNoteDraft = { complaints: "Fever 3 days", examination: "Temp 101 F", diagnosis: "Viral fever", advice: "Fluids, paracetamol" };
