// Public API of the opd module for other modules (lab, pharmacy, ipd ...).
export { opdService } from './opd.service.ts';
export { registerBillCancelledHandler } from './events/bill-cancelled.ts';
