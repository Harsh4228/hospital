import { indentsService } from './indents.service.ts';
import { purchasesService } from './purchases.service.ts';
import { stockService } from './stock.service.ts';

export { allocateFirstExpiry } from './inventory.shared.ts';
export { EXPIRY_WARNING_DAYS } from './inventory.shared.ts';
export { suggestOrderQuantity } from './stock.service.ts';

// The public inventory service: items and stock, suppliers and goods received, indents and issues.
// Each sub-service keeps its own methods; `this` inside them is this combined object.
export const inventoryService = {
  ...stockService,
  ...purchasesService,
  ...indentsService,
};
