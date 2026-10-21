// Response types for the auth endpoints. Written to match backend/openapi.yaml.

export interface RoleRef {
  id: string;
  key: string;
  name: string;
}

export interface User {
  id: string;
  hospitalId: string;
  branchId: string;
  email: string;
  fullName: string;
  phone: string | null;
  roleId: string;
  role: RoleRef;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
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

export interface UsersQuery {
  page: number;
  pageSize: number;
  search?: string;
  roleId?: string;
  isActive?: boolean;
}
