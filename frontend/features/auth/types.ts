// Response types for the auth endpoints. Written to match backend/openapi.yaml.

export interface RoleRef {
  id: string;
  key: string;
  name: string;
}

export const roleNames = (roles: { name: string }[]) => roles.map((r) => r.name).join(", ");

export interface User {
  id: string;
  // Goes up on every save; edits send it back (409 STALE_RECORD if someone saved first).
  version: number;
  hospitalId: string;
  branchId: string;
  email: string;
  fullName: string;
  phone: string | null;
  // One or more roles; permissions are the union of all of them.
  roles: (RoleRef & { isSystem: boolean })[];
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  failedLoginCount: number;
  passwordChangedAt: string | null;
  // When the temporary password stops working; null once the user has chosen their own.
  temporaryPasswordExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Me {
  user: User;
  permissions: string[];
  hospital: {
    id: string;
    name: string;
    timezone: string;
    currency: string;
    country: string;
    sessionIdleMinutes: number;
  };
}

export interface Role {
  id: string;
  // Goes up on every save; edits send it back (409 STALE_RECORD if someone saved first).
  version: number;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  activeUserCount: number;
}

export interface PermissionInfo {
  key: string;
  module: string;
  description: string;
}

export const USER_STATUSES = ["active", "locked", "password_pending", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface UsersQuery {
  page: number;
  pageSize: number;
  search?: string;
  roleId?: string;
  isActive?: boolean;
  status?: UserStatus;
  // API sort: "fullName", "email", "lastLoginAt", each with a leading - for descending.
  sort?: string;
}

// One login on one device (a refresh token family).
export interface Session {
  id: string;
  startedAt: string;
  lastActiveAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

// Present only when the API generated the temporary password; it is shown once.
export type WithTemporaryPassword<T> = T & { temporaryPassword?: string };
