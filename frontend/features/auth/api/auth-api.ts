import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { Me, PermissionInfo, Role, Session, User, UsersQuery, WithTemporaryPassword } from "../types";
import type { ChangePasswordValues, CreateUserValues, LoginValues, UpdateUserValues } from "../schemas/auth-schemas";

export const authApi = {
  login: (body: LoginValues) => apiRequest<{ data: unknown }>("/auth/login", { method: "POST", body }),
  logout: () => apiRequest<void>("/auth/logout", { method: "POST" }),
  me: () => apiRequest<{ data: Me }>("/auth/me").then((res) => res.data),
  changePassword: (body: Omit<ChangePasswordValues, "confirmPassword">) =>
    apiRequest<void>("/auth/change-password", { method: "POST", body }),

  listUsers: (query: UsersQuery) => apiRequest<Page<User>>("/users", { query: { ...query } }),
  getUser: (id: string) => apiRequest<{ data: User }>(`/users/${id}`).then((res) => res.data),
  createUser: (body: CreateUserValues, idempotencyKey?: string) =>
    apiRequest<{ data: WithTemporaryPassword<User> }>("/users", { method: "POST", body, idempotencyKey }).then((res) => res.data),
  updateUser: (id: string, body: UpdateUserValues & { version: number }) =>
    apiRequest<{ data: User }>(`/users/${id}`, { method: "PATCH", body }).then((res) => res.data),
  // Leave the password out to have one generated; it comes back once.
  resetPassword: (id: string, temporaryPassword?: string) =>
    apiRequest<{ data: { temporaryPassword?: string } }>(`/users/${id}/reset-password`, { method: "POST", body: temporaryPassword ? { temporaryPassword } : {} }).then(
      (res) => res.data,
    ),
  unlockUser: (id: string) => apiRequest<{ data: User }>(`/users/${id}/unlock`, { method: "POST" }).then((res) => res.data),
  userSessions: (id: string) => apiRequest<{ data: Session[] }>(`/users/${id}/sessions`).then((res) => res.data),
  endUserSession: (id: string, sessionId: string) => apiRequest<void>(`/users/${id}/sessions/${sessionId}`, { method: "DELETE" }),
  endAllUserSessions: (id: string) => apiRequest<void>(`/users/${id}/sessions/end-all`, { method: "POST" }),

  mySessions: () => apiRequest<{ data: Session[] }>("/auth/sessions").then((res) => res.data),
  endMySession: (sessionId: string) => apiRequest<void>(`/auth/sessions/${sessionId}`, { method: "DELETE" }),
  endMyOtherSessions: () => apiRequest<void>("/auth/sessions/end-others", { method: "POST" }),

  listRoles: () => apiRequest<{ data: Role[] }>("/roles").then((res) => res.data),
  listPermissions: () => apiRequest<{ data: PermissionInfo[] }>("/permissions").then((res) => res.data),
  updateRolePermissions: (id: string, permissions: string[], version: number) =>
    apiRequest<{ data: Role }>(`/roles/${id}/permissions`, { method: "PUT", body: { permissions, version } }).then((res) => res.data),
};
