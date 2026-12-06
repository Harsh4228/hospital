import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { bedsApi } from '../api/beds-api';
import type {
  CreateBedInput,
  CreateBedTariffInput,
  CreateRoomInput,
  CreateWardInput,
  ListBedsQuery,
  UpdateBedInput,
  UpdateBedStatusInput,
  UpdateWardInput,
} from '../types';

export const bedsKeys = {
  all: ['beds'] as const,
  board: (query?: ListBedsQuery) => ['beds', 'board', query] as const,
  wards: ['beds', 'wards'] as const,
  tariffs: (bedType?: string) => ['beds', 'tariffs', bedType] as const,
  detail: (id: string) => ['beds', 'detail', id] as const,
};

export function useBeds(query?: ListBedsQuery) {
  return useQuery({
    queryKey: bedsKeys.board(query),
    queryFn: () => bedsApi.listBeds(query),
    ...CACHE.live(POLL.board),
  });
}

export function useBed(id: string) {
  return useQuery({
    queryKey: bedsKeys.detail(id),
    queryFn: () => bedsApi.getBed(id),
    enabled: Boolean(id),
  });
}

export function useWards() {
  return useQuery({
    queryKey: bedsKeys.wards,
    queryFn: () => bedsApi.listWards(),
  });
}

export function useTariffs(bedType?: string) {
  return useQuery({
    queryKey: bedsKeys.tariffs(bedType),
    queryFn: () => bedsApi.listTariffs(bedType),
  });
}

export function useUpdateBedStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBedStatusInput }) =>
      bedsApi.updateStatus(id, input),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.all });
      queryClient.invalidateQueries({ queryKey: bedsKeys.detail(vars.id) });
    },
  });
}

export function useCreateWard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWardInput) => bedsApi.createWard(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.wards });
    },
  });
}

export function useUpdateWard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateWardInput }) =>
      bedsApi.updateWard(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.wards });
    },
  });
}

export function useCreateRoom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoomInput) => bedsApi.createRoom(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.wards });
      queryClient.invalidateQueries({ queryKey: bedsKeys.all });
    },
  });
}

export function useCreateBed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBedInput) => bedsApi.createBed(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.all });
      queryClient.invalidateQueries({ queryKey: bedsKeys.wards });
    },
  });
}

export function useUpdateBed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBedInput }) =>
      bedsApi.updateBed(id, input),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.all });
      queryClient.invalidateQueries({ queryKey: bedsKeys.detail(vars.id) });
    },
  });
}

export function useCreateTariff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBedTariffInput) => bedsApi.createTariff(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bedsKeys.tariffs() });
    },
  });
}

