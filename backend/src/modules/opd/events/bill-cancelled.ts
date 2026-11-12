import { subscribe } from '../../../common/events.ts';
import { opdService } from '../opd.service.ts';

// Called once at startup from app.ts. Runs inside billing's cancelling transaction.
export function registerBillCancelledHandler() {
  subscribe('BillingBillCancelled', async (ctx, event, tx) => {
    if (event.source === 'OPD') await opdService.releaseBill(ctx, event.billId, tx);
  });
}
