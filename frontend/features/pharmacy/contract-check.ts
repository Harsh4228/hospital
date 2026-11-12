// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type {
  DispenseBody,
  DispenseItemBody,
  PharmacyAdjustmentDetail,
  PharmacyBatchSummary,
  PharmacyMedicineDetail,
  PharmacyMedicineSummary,
  PharmacyOverview,
  PharmacyPrescriptionDetail,
  PharmacyPrescriptionSummary,
  PharmacyPurchaseDetail,
  PharmacyPurchaseSummary,
  PharmacyReturnDetail,
  PharmacySaleDetail,
  PharmacySaleSummary,
  ReturnBody,
  ReturnItemBody,
  SaleBody,
  SaleItemBody,
} from "./types";

export const contract: [
  SameFields<PharmacyOverview, ApiSchema<"PharmacyOverview">>,
  SameFields<PharmacyMedicineSummary, ApiSchema<"PharmacyMedicineSummary">>,
  SameFields<PharmacyMedicineDetail, ApiSchema<"PharmacyMedicineDetail">>,
  SameFields<PharmacyBatchSummary, ApiSchema<"PharmacyBatchSummary">>,
  SameFields<PharmacyPurchaseSummary, ApiSchema<"PharmacyPurchaseSummary">>,
  SameFields<PharmacyPurchaseDetail, ApiSchema<"PharmacyPurchaseDetail">>,
  SameFields<PharmacyAdjustmentDetail, ApiSchema<"PharmacyAdjustmentDetail">>,
  SameFields<PharmacyPrescriptionSummary, ApiSchema<"PharmacyPrescriptionSummary">>,
  SameFields<PharmacyPrescriptionDetail, ApiSchema<"PharmacyPrescriptionDetail">>,
  SameFields<PharmacySaleSummary, ApiSchema<"PharmacySaleSummary">>,
  SameFields<PharmacySaleDetail, ApiSchema<"PharmacySaleDetail">>,
  SameFields<PharmacyReturnDetail, ApiSchema<"PharmacyReturnDetail">>,
  SameFields<DispenseBody, ApiSchema<"DispensePrescriptionInput">>,
  SameFields<DispenseItemBody, ApiSchema<"DispenseItemInput">>,
  SameFields<SaleBody, ApiSchema<"CreatePharmacySaleInput">>,
  SameFields<SaleItemBody, ApiSchema<"CreatePharmacySaleItemInput">>,
  SameFields<ReturnBody, ApiSchema<"CreatePharmacyReturnInput">>,
  SameFields<ReturnItemBody, ApiSchema<"CreatePharmacyReturnItemInput">>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];

