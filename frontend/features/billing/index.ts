// Public API of the billing feature. Other code imports only from here.
export { BillsPage } from "./components/bills-page";
export { NewBillPage } from "./components/new-bill-page";
export { BillDetailPage } from "./components/bill-detail-page";
export { ReceiptsPage } from "./components/receipts-page";
export { BillPrintPage } from "./components/bill-print-page";
export { ReceiptPrintPage } from "./components/receipt-print-page";
export { PatientBillingTab, PatientServicesTab } from "./components/patient-billing-tabs";
export type { BillSummary, BillDetail, Payment, PatientAccount } from "./types";
export { BillingTimelineSource } from "./components/billing-timeline-source";
export { TariffsPage } from "./components/tariffs-page";
export { TariffRatesPage, type RateService } from "./components/tariff-rates-page";
export { CorporatesPage } from "./components/corporates-page";
export type { Tariff, Corporate, CreditNote } from "./types";
