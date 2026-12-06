// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type {
  PortalBooking,
  PortalDischargeSummary,
  PortalDoctor,
  PortalFamilyLink,
  PortalFamilyMember,
  PortalFeedback,
  PortalLabReport,
  PortalLabReportSummary,
  PortalLink,
  PortalPrescription,
  PortalSlots,
  PortalView,
} from "./types";

export const contract: [
  SameFields<PortalLink, ApiSchema<"PortalLink">>,
  SameFields<PortalView, ApiSchema<"PortalView">>,
  SameFields<PortalFamilyLink, ApiSchema<"PortalFamilyLink">>,
  SameFields<PortalFamilyMember, ApiSchema<"PortalFamilyMember">>,
  SameFields<PortalFeedback, ApiSchema<"PortalFeedback">>,
  SameFields<PortalDoctor, ApiSchema<"PortalDoctor">>,
  SameFields<PortalSlots, ApiSchema<"PortalSlots">>,
  SameFields<PortalBooking, ApiSchema<"PortalBooking">>,
  SameFields<PortalLabReportSummary, ApiSchema<"PortalLabReportSummary">>,
  SameFields<PortalLabReport, ApiSchema<"PortalLabReport">>,
  SameFields<PortalPrescription, ApiSchema<"PortalPrescription">>,
  SameFields<PortalDischargeSummary, ApiSchema<"PortalDischargeSummary">>,
] = [true, true, true, true, true, true, true, true, true, true, true, true];
