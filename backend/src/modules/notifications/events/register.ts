import { subscribe } from '../../../common/events.ts';
import { notificationsService as s } from '../notifications.service.ts';

// Called once at startup from app.ts. Each handler runs inside the publisher's transaction.
export function registerNotificationHandlers() {
  subscribe('LabResultVerified', (ctx, event, tx) => s.onLabResultVerified(ctx, event, tx));
  subscribe('LabCriticalResult', (ctx, event, tx) => s.onLabCriticalResult(ctx, event, tx));
  subscribe('PharmacyStockLow', (ctx, event, tx) => s.onPharmacyStockLow(ctx, event, tx));
  subscribe('InventoryStockLow', (ctx, event, tx) => s.onInventoryStockLow(ctx, event, tx));
  subscribe('IpdPatientAdmitted', (ctx, event, tx) => s.onIpdPatientAdmitted(ctx, event, tx));
  subscribe('CssdLoadRecalled', (ctx, event, tx) => s.onCssdLoadRecalled(ctx, event, tx));
}
