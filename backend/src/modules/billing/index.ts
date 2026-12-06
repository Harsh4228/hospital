// Public API of the billing module for other modules (OPD, IPD, pharmacy, the patient portal ...).
// billingService.addCharge(ctx, input, tx?) adds one service-master line to the patient's open bill.
export { billingService, type AddChargeInput } from './billing.service.ts';
export { packagesService } from './packages.service.ts';
