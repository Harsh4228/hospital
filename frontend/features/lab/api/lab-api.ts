import { apiRequest, type Page } from "@/shared/lib/api-client";
import type {
  CancelOrderForm,
  CollectSampleForm,
  CorrectResultForm,
  CreateWalkInOrderForm,
  EnterResultsForm,
  LabTestForm,
} from "../schemas/lab-schemas";
import type {
  LabOrderDetail,
  LabOrdersQuery,
  LabOrderSummary,
  LabTestDetail,
  LabTestsQuery,
  LabTestSummary,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const labApi = {
  // Test Master
  listTests: (query: LabTestsQuery) =>
    apiRequest<Page<LabTestSummary>>("/lab/tests", { query: { ...query } }),

  getTest: (id: string) =>
    apiRequest<{ data: LabTestDetail }>(`/lab/tests/${id}`).then(unwrap),

  createTest: (body: LabTestForm, idempotencyKey?: string) =>
    apiRequest<{ data: LabTestDetail }>("/lab/tests", {
      method: "POST",
      body,
      idempotencyKey,
    }).then(unwrap),

  updateTest: (id: string, body: Partial<LabTestForm> & { version: number }) =>
    apiRequest<{ data: LabTestDetail }>(`/lab/tests/${id}`, {
      method: "PATCH",
      body,
    }).then(unwrap),

  // Orders & Flow
  listOrders: (query: LabOrdersQuery) =>
    apiRequest<Page<LabOrderSummary>>("/lab/orders", { query: { ...query } }),

  getOrder: (id: string) =>
    apiRequest<{ data: LabOrderDetail }>(`/lab/orders/${id}`).then(unwrap),

  createOrder: (body: CreateWalkInOrderForm, idempotencyKey?: string) =>
    apiRequest<{ data: LabOrderDetail }>("/lab/orders", {
      method: "POST",
      body: {
        ...body,
        source: "WALK_IN" as const,
      },
      idempotencyKey,
    }).then(unwrap),

  cancelOrder: (id: string, body: CancelOrderForm & { version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: LabOrderDetail }>(`/lab/orders/${id}/cancel`, {
      method: "POST",
      body,
      idempotencyKey,
    }).then(unwrap),

  collectSample: (id: string, body: CollectSampleForm & { version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: LabOrderDetail }>(`/lab/orders/${id}/collect`, {
      method: "POST",
      body,
      idempotencyKey,
    }).then(unwrap),

  enterResults: (id: string, body: EnterResultsForm & { version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: LabOrderDetail }>(`/lab/orders/${id}/results`, {
      method: "POST",
      body,
      idempotencyKey,
    }).then(unwrap),

  verifyOrder: (id: string, version: number, idempotencyKey?: string) =>
    apiRequest<{ data: LabOrderDetail }>(`/lab/orders/${id}/verify`, {
      method: "POST",
      body: { version },
      idempotencyKey,
    }).then(unwrap),

  correctResult: (id: string, body: CorrectResultForm & { version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: LabOrderDetail }>(`/lab/orders/${id}/correct`, {
      method: "POST",
      body,
      idempotencyKey,
    }).then(unwrap),
};

