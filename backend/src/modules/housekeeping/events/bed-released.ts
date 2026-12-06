import { subscribe } from '../../../common/events.ts';
import { housekeepingService } from '../housekeeping.service.ts';

// A bed left by a discharge or transfer gets a discharge (terminal) clean request on the board,
// inside the releasing transaction. Needs the BedsBedReleased event (wave6-snippets/housekeeping.md).
export function registerHousekeepingBedReleased() {
  subscribe('BedsBedReleased', async (ctx, event, tx) => {
    await housekeepingService.requestDischargeClean(ctx, { bedId: event.bedId, admissionId: event.admissionId }, tx);
  });
}
