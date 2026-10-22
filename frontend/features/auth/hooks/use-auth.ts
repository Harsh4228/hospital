"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { authApi } from "../api/auth-api";
import type { UsersQuery } from "../types";
import type { CreateUserValues, UpdateUserValues } from "../schemas/auth-schemas";

export const authKeys = {
  me: ["auth", "me"] as const,
  users: (query: UsersQuery) => ["auth", "users", query] as const,
  allUsers: ["auth", "users"] as const,
  user: (id: string) => ["auth", "users", "detail", id] as const,
  userSessions: (id: string) => ["auth", "users", "sessions", id] as const,
  mySessions: ["auth", "my-sessions"] as const,
  roles: ["auth", "roles"] as const,
  permissions: ["auth", "permissions"] as const,
};

export function useMe() {
  return useQuery({ queryKey: authKeys.me, queryFn: authApi.me, staleTime: 60_000, retry: false });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.login,
    onSuccess: () => queryClient.clear(),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    // Whatever the API says, this browser is logged out and keeps no patient data in memory.
    onSettled: () => queryClient.clear(),
  });
}

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  });
}

export function useUsers(query: UsersQuery, enabled = true) {
  return useQuery({ queryKey: authKeys.users(query), queryFn: () => authApi.listUsers(query), placeholderData: keepPreviousData, enabled });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: CreateUserValues) => authApi.createUser(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: authKeys.allUsers });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values, version }: { id: string; values: UpdateUserValues; version: number }) => authApi.updateUser(id, { ...values, version }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: authKeys.allUsers });
      queryClient.invalidateQueries({ queryKey: authKeys.roles });
    },
  });
}

export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, temporaryPassword }: { id: string; temporaryPassword?: string }) => authApi.resetPassword(id, temporaryPassword),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.allUsers }),
  });
}

export function useUser(id: string) {
  return useQuery({ queryKey: authKeys.user(id), queryFn: () => authApi.getUser(id) });
}

export function useUnlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.unlockUser,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.allUsers }),
  });
}

export function useUserSessions(id: string, enabled = true) {
  return useQuery({ queryKey: authKeys.userSessions(id), queryFn: () => authApi.userSessions(id), enabled });
}

export function useEndUserSession(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => authApi.endUserSession(id, sessionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.userSessions(id) }),
  });
}

export function useEndAllUserSessions(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authApi.endAllUserSessions(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.userSessions(id) }),
  });
}

export function useMySessions() {
  return useQuery({ queryKey: authKeys.mySessions, queryFn: authApi.mySessions });
}

export function useEndMySession() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: authApi.endMySession, onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.mySessions }) });
}

export function useEndMyOtherSessions() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: authApi.endMyOtherSessions, onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.mySessions }) });
}

export function useRoles(enabled = true) {
  return useQuery({ queryKey: authKeys.roles, queryFn: authApi.listRoles, enabled });
}

export function usePermissionCatalog() {
  return useQuery({ queryKey: authKeys.permissions, queryFn: authApi.listPermissions, staleTime: Infinity });
}

export function useUpdateRolePermissions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, permissions, version }: { id: string; permissions: string[]; version: number }) => authApi.updateRolePermissions(id, permissions, version),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: authKeys.roles });
      queryClient.invalidateQueries({ queryKey: authKeys.me });
    },
  });
}
