"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../api/auth-api";
import type { UsersQuery } from "../types";
import type { UpdateUserValues } from "../schemas/auth-schemas";

export const authKeys = {
  me: ["auth", "me"] as const,
  users: (query: UsersQuery) => ["auth", "users", query] as const,
  allUsers: ["auth", "users"] as const,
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

export function useUsers(query: UsersQuery) {
  return useQuery({ queryKey: authKeys.users(query), queryFn: () => authApi.listUsers(query), placeholderData: keepPreviousData });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.createUser,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.allUsers }),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id: string; values: UpdateUserValues }) => authApi.updateUser(id, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: authKeys.allUsers });
      queryClient.invalidateQueries({ queryKey: authKeys.roles });
    },
  });
}

export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, temporaryPassword }: { id: string; temporaryPassword: string }) => authApi.resetPassword(id, temporaryPassword),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.allUsers }),
  });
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
    mutationFn: ({ id, permissions }: { id: string; permissions: string[] }) => authApi.updateRolePermissions(id, permissions),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: authKeys.roles });
      queryClient.invalidateQueries({ queryKey: authKeys.me });
    },
  });
}
