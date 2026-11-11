import type { Notification } from "./types";

export function notificationFixture(overrides: Partial<Notification> = {}): Notification {
  return {
    id: "n-1",
    kind: "LAB_RESULT",
    title: "Lab result ready",
    body: "Results for a test you ordered are verified.",
    link: "/lab/orders/order-1",
    patientId: "patient-1",
    readAt: null,
    acknowledgedAt: null,
    createdAt: "2026-11-11T04:11:00.000Z",
    ...overrides,
  };
}

export const CRITICAL_FIXTURE = notificationFixture({
  id: "n-critical",
  kind: "LAB_CRITICAL",
  title: "Critical value: Potassium",
  body: "7.1 is critically high. Review the patient now.",
});

export const page = (data: Notification[]) => ({ data, meta: { page: 1, pageSize: 15, total: data.length } });
