# 0018. Pharmacy sales are billed through billing

Date: 2026-11-11 · Status: Accepted

## Context

A pharmacy sale takes money, so it must appear in the patient's dues, receipts, refunds, the daily collection and the reports. Pharmacy could keep its own payments, but then every money screen and report would have to add two sources together, and a patient's account would be split.

## Decision

- A dispense or counter sale to a registered patient creates a draft bill through `billingService.createSaleBill`, inside the sale's transaction. The cashier takes payment on that bill as on any other.
- A walk-in sale without a patient has no bill; its sale record is the receipt.
- Each sale line is priced by the API from the medicine master and keeps that price and tax, as bill lines do. The browser never sends a price.
- Stock is taken with conditional updates (`pharmacyRepository.changeStock`) in the same transaction, so two counters can never sell the same units, and a failed bill undoes the stock change.
- A return is made against a sale. Its refund is the returned share of each line's total, and is paid through billing as a refund. Only unexpired stock goes back on the shelf.

## Consequences

- Dues, receipts, refunds and reports have one source.
- Changing a medicine's price affects new sales only.
- For an admitted patient, adding the sale to the admission's running bill instead of a separate bill is still to do.
