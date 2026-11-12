import type {
  PharmacyBatchSummary,
  PharmacyMedicineDetail,
  PharmacyMedicineSummary,
  PharmacyOverview,
  PharmacyPrescriptionDetail,
  PharmacyPrescriptionSummary,
  PharmacyPurchaseSummary,
  PharmacySaleDetail,
  PharmacySaleSummary,
} from "./types";

export const mockPharmacyOverview: PharmacyOverview = {
  totalMedicines: 120,
  lowStockCount: 4,
  nearExpiryCount: 3,
  expiredCount: 1,
  totalStockValueMinor: 45000000,
  todaySalesCount: 15,
  todaySalesMinor: 850000,
};

export const mockMedicineSummary: PharmacyMedicineSummary = {
  id: "med-1",
  code: "PARACET500",
  name: "Paracetamol 500mg",
  genericName: "Paracetamol",
  category: "Analgesics",
  form: "Tablet",
  strength: "500 mg",
  unit: "strip",
  priceMinor: 2500,
  taxPercent: 5,
  reorderLevel: 20,
  quantityOnHand: 150,
  isActive: true,
  batchesCount: 2,
};

export const mockMedicineDetail: PharmacyMedicineDetail = {
  ...mockMedicineSummary,
  version: 1,
  batches: [
    {
      id: "batch-1",
      batchNumber: "B-2026-01",
      expiryDate: "2027-08-31",
      quantity: 100,
      unitCostMinor: 1200,
      mrpMinor: 2500,
      receivedAt: "2026-09-01T04:30:00.000Z",
      isExpired: false,
      isNearExpiry: false,
    },
    {
      id: "batch-2",
      batchNumber: "B-2026-02",
      expiryDate: "2026-11-20",
      quantity: 50,
      unitCostMinor: 1200,
      mrpMinor: 2500,
      receivedAt: "2026-09-15T04:30:00.000Z",
      isExpired: false,
      isNearExpiry: true,
    },
  ],
};

export const mockBatchSummary: PharmacyBatchSummary = {
  id: "batch-1",
  medicineId: "med-1",
  medicineName: "Paracetamol 500mg",
  medicineCode: "PARACET500",
  batchNumber: "B-2026-01",
  expiryDate: "2027-08-31",
  quantity: 100,
  unitCostMinor: 1200,
  mrpMinor: 2500,
  receivedAt: "2026-09-01T04:30:00.000Z",
  isExpired: false,
  isNearExpiry: false,
};

export const mockPurchaseSummary: PharmacyPurchaseSummary = {
  id: "pur-1",
  purchaseNumber: "PH-GRN-26-27-0001",
  supplierId: "supp-1",
  supplierName: "Apex Pharma Ltd",
  supplierInvoiceNumber: "INV-8899",
  invoiceDate: "2026-10-15",
  receivedAt: "2026-10-16T05:00:00.000Z",
  totalMinor: 1500000,
  lineCount: 3,
};

export const mockPrescriptionSummary: PharmacyPrescriptionSummary = {
  visitId: "visit-1",
  visitNumber: "OPD-000042",
  patientId: "patient-1",
  patientName: "Asha Rao",
  uhid: "MRN-000123",
  doctorId: "doc-1",
  doctorName: "Dr Meera Iyer",
  completedAt: "2026-10-21T09:30:00.000Z",
  itemCount: 2,
  status: "PENDING",
};

export const mockPrescriptionDetail: PharmacyPrescriptionDetail = {
  visitId: "visit-1",
  visitNumber: "OPD-000042",
  patientId: "patient-1",
  patientName: "Asha Rao",
  uhid: "MRN-000123",
  gender: "FEMALE",
  age: "42 y",
  allergies: ["Penicillin", "Sulfa"],
  doctorId: "doc-1",
  doctorName: "Dr Meera Iyer",
  completedAt: "2026-10-21T09:30:00.000Z",
  diagnosis: "Viral Upper Respiratory Infection",
  items: [
    {
      id: "item-1",
      medicine: "Paracetamol 500mg",
      medicineId: "med-1",
      dose: "1 tablet",
      frequency: "Three times daily (TDS)",
      duration: "5 days",
      instructions: "After food",
      availableStock: 150,
      availableBatches: [mockBatchSummary],
    },
    {
      id: "item-2",
      medicine: "Cetirizine 10mg",
      medicineId: "med-2",
      dose: "1 tablet",
      frequency: "Once daily at night (OD)",
      duration: "5 days",
      instructions: "May cause drowsiness",
      availableStock: 80,
      availableBatches: [],
    },
  ],
};

export const mockSaleSummary: PharmacySaleSummary = {
  id: "sale-1",
  saleNumber: "PHS-26-27-00001",
  patientId: "patient-1",
  patientName: "Asha Rao",
  uhid: "MRN-000123",
  prescriptionId: "visit-1",
  billId: "bill-1",
  status: "COMPLETED",
  subtotalMinor: 12500,
  taxMinor: 625,
  totalMinor: 13125,
  itemCount: 1,
  createdAt: "2026-10-21T10:00:00.000Z",
};

export const mockSaleDetail: PharmacySaleDetail = {
  ...mockSaleSummary,
  note: "Dispensed against OPD-000042",
  billNumber: "BILL-26-27-00042",
  lines: [
    {
      id: "sl-1",
      medicineId: "med-1",
      medicineName: "Paracetamol 500mg",
      batchId: "batch-1",
      batchNumber: "B-2026-01",
      expiryDate: "2027-08-31",
      quantity: 5,
      returnedQuantity: 0,
      unitPriceMinor: 2500,
      taxPercent: 5,
      taxMinor: 625,
      totalMinor: 13125,
      substitutionReason: null,
    },
  ],
};


// A medicine that matches the fixture patient's recorded allergy (Penicillin).
export const mockAllergyMedicine: PharmacyMedicineDetail = {
  ...mockMedicineDetail,
  id: "med-3",
  code: "AMOX250",
  name: "Amoxicillin 250mg",
  genericName: "Amoxicillin (Penicillin)",
  priceMinor: 4000,
  taxPercent: 12,
  batches: [{ ...mockMedicineDetail.batches[0], id: "batch-3", batchNumber: "AMX-01" }],
};

export const mockCetirizine: PharmacyMedicineDetail = {
  ...mockMedicineDetail,
  id: "med-2",
  code: "CET10",
  name: "Cetirizine 10mg",
  genericName: "Cetirizine",
  priceMinor: 1000,
  taxPercent: 5,
  batches: [],
};
