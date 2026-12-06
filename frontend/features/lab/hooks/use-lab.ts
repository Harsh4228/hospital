"use client";

import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { labApi } from "../api/lab-api";
import type {
  CancelOrderForm,
  CollectSampleForm,
  CorrectResultForm,
  CreateWalkInOrderForm,
  EnterResultsForm,
  LabPackageForm,
  LabTestForm,
  OutsourceForm,
  ReceiveOutsourcedForm,
} from "../schemas/lab-schemas";
import { toOutsourceBody, toReceiveBody } from "../schemas/lab-schemas";
import type { LabOrderDetail, LabOrdersQuery, LabPackagesQuery, LabTestsQuery } from "../types";

export const labKeys = {
  all: ["lab"] as const,
  tests: ["lab", "tests"] as const,
  testsList: (query: LabTestsQuery) => ["lab", "tests", query] as const,
  testDetail: (id: string) => ["lab", "tests", id] as const,
  orders: ["lab", "orders"] as const,
  ordersList: (query: LabOrdersQuery) => ["lab", "orders", query] as const,
  orderDetail: (id: string) => ["lab", "orders", id] as const,
  packages: ["lab", "packages"] as const,
  packagesList: (query: LabPackagesQuery) => ["lab", "packages", query] as const,
  packageDetail: (id: string) => ["lab", "packages", id] as const,
};

// Package hooks
export function useLabPackages(query: LabPackagesQuery, { enabled = true } = {}) {
  return useQuery({
    queryKey: labKeys.packagesList(query),
    queryFn: () => labApi.listPackages(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreateLabPackage() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: LabPackageForm) => labApi.createPackage(body, idem.keyFor(body)),
    onSuccess: (pkg) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.packages });
      queryClient.setQueryData(labKeys.packageDetail(pkg.id), pkg);
    },
  });
}

export function useUpdateLabPackage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Omit<LabPackageForm, "serviceId">> & { version: number } }) =>
      labApi.updatePackage(id, body),
    onSuccess: (pkg) => {
      queryClient.invalidateQueries({ queryKey: labKeys.packages });
      queryClient.setQueryData(labKeys.packageDetail(pkg.id), pkg);
    },
  });
}

// Outsourced test hooks
function useOrderMutation<V>(fn: (vars: V, key: string) => Promise<LabOrderDetail>, keyOf: (vars: V) => unknown) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: V) => fn(vars, idem.keyFor(keyOf(vars))),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
    },
  });
}

export function useOutsourceTests() {
  return useOrderMutation(
    ({ id, body, version }: { id: string; body: OutsourceForm; version: number }, key) =>
      labApi.outsource(id, { ...toOutsourceBody(body), version }, key),
    (vars) => ({ ...vars, action: "outsource" }),
  );
}

export function useReceiveOutsourced() {
  return useOrderMutation(
    ({ id, body, version }: { id: string; body: ReceiveOutsourcedForm; version: number }, key) =>
      labApi.receiveOutsourced(id, { ...toReceiveBody(body), version }, key),
    (vars) => ({ ...vars, action: "receive" }),
  );
}

// Test Master hooks
export function useLabTests(query: LabTestsQuery, { enabled = true } = {}) {
  return useQuery({
    queryKey: labKeys.testsList(query),
    queryFn: () => labApi.listTests(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useLabTest(id: string) {
  return useQuery({
    queryKey: labKeys.testDetail(id),
    queryFn: () => labApi.getTest(id),
    enabled: Boolean(id),
  });
}

// Several tests at once (the tests on an order), sharing the cache with useLabTest.
export function useLabTestsByIds(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({ queryKey: labKeys.testDetail(id), queryFn: () => labApi.getTest(id) })),
    combine: (results) => ({
      data: results.every((r) => r.data) ? results.map((r) => r.data!) : undefined,
      isPending: results.some((r) => r.isPending),
      error: results.find((r) => r.error)?.error ?? null,
    }),
  });
}

export function useCreateLabTest() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: LabTestForm) => labApi.createTest(body, idem.keyFor(body)),
    onSuccess: (test) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.tests });
      queryClient.setQueryData(labKeys.testDetail(test.id), test);
    },
  });
}

export function useUpdateLabTest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<LabTestForm> & { version: number } }) =>
      labApi.updateTest(id, body),
    onSuccess: (test) => {
      queryClient.invalidateQueries({ queryKey: labKeys.tests });
      queryClient.setQueryData(labKeys.testDetail(test.id), test);
    },
  });
}

// Order hooks
export function useLabOrders(query: LabOrdersQuery, { enabled = true } = {}) {
  return useQuery({
    queryKey: labKeys.ordersList(query),
    queryFn: () => labApi.listOrders(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useLabOrder(id: string) {
  return useQuery({
    queryKey: labKeys.orderDetail(id),
    queryFn: () => labApi.getOrder(id),
    enabled: Boolean(id),
  });
}

export function useCreateLabOrder() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: CreateWalkInOrderForm) => labApi.createOrder(body, idem.keyFor(body)),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
      queryClient.invalidateQueries({ queryKey: ["billing"] });
    },
  });
}

export function useCancelLabOrder() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id: string; body: CancelOrderForm; version: number }) =>
      labApi.cancelOrder(id, { ...body, version }, idem.keyFor({ id, ...body, version })),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
    },
  });
}

export function useCollectSample() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id: string; body: CollectSampleForm; version: number }) =>
      labApi.collectSample(id, { ...body, version }, idem.keyFor({ id, ...body, version })),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
    },
  });
}

export function useEnterResults() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id: string; body: EnterResultsForm; version: number }) =>
      labApi.enterResults(id, { ...body, version }, idem.keyFor({ id, ...body, version })),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
    },
  });
}

export function useVerifyLabOrder() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      labApi.verifyOrder(id, version, idem.keyFor({ id, version, action: "verify" })),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
    },
  });
}

export function useCorrectResult() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id: string; body: CorrectResultForm; version: number }) =>
      labApi.correctResult(id, { ...body, version }, idem.keyFor({ id, ...body, version })),
    onSuccess: (order) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: labKeys.orders });
      queryClient.setQueryData(labKeys.orderDetail(order.id), order);
    },
  });
}

