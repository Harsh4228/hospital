import { StatusPill } from "@/shared/components/status-pill";
import type { PharmacyBatchSummary } from "../types";

// A batch's state in a word: expired stock can hurt a patient, so it is critical.
export function BatchStatus({ batch }: { batch: Pick<PharmacyBatchSummary, "isExpired" | "isNearExpiry" | "quantity"> }) {
  if (batch.isExpired) return <StatusPill tone="critical">Expired</StatusPill>;
  if (batch.quantity === 0) return <StatusPill tone="neutral">Used up</StatusPill>;
  if (batch.isNearExpiry) return <StatusPill tone="warning">Expires soon</StatusPill>;
  return <StatusPill tone="success">In stock</StatusPill>;
}
