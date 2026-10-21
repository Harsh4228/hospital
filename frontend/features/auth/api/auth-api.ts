import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { Me, PermissionInfo, Role, User, UsersQuery } from "../types";
import type { ChangePasswordValues, CreateUserValues, LoginValues, UpdateUserValues } from "../schemas/auth-schemas";

export const authApi = {
  login: (body: LoginValues) => apiRequest<{ data: unknown }>("/auth/login", { method: "POST", body }),
  logout: () => apiRequest<void>("/auth/logout", { method: "POST" }),
  me: () => apiRequest<{ data: Me }>("/auth/me").then((res) => res.data),
  changePassword: (body: Omit<ChangePasswordValues, "confirmPassword">) =>
    apiRequest<void>("/auth/change-password", { method: "POST", body }),

  listUsers: (query: UsersQuery) => apiRequest<Page<User>>("/users", { query: { ...query } }),
  createUser: (body: CreateUserValues) => apiRequest<{ data: User }>("/users", { method: "POST", body }).then((res) => res.data),
  updateUser: (id: string, body: UpdateUserValues) =>
    apiRequest<{ data: User }>(`/users/${id}`, { method: "PATCH", body }).then((res) => res.data),
  resetPassword: (id: string, temporaryPassword: string) =>
    apiRequest<void>(`/users/${id}/reset-password`, { method: "POST", body: { temporaryPassword } }),

  listRoles: () => apiRequest<{ data: Role[] }>("/roles").then((res) => res.data),
  listPermissions: () => apiRequest<{ data: PermissionInfo[] }>("/permissions").then((res) => res.data),
  updateRolePermissions: (id: string, permissions: string[]) =>
    apiRequest<{ data: Role }>(`/roles/${id}/permissions`, { method: "PUT", body: { permissions } }).then((res) => res.data),
};
