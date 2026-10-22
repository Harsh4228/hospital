import { StatusPill } from "@/shared/components/status-pill";
import type { User } from "../types";

// One word for where an account stands, in the order that matters most.
export function UserStatus({ user }: { user: Pick<User, "isActive" | "lockedUntil" | "mustChangePassword" | "temporaryPasswordExpiresAt"> }) {
  if (!user.isActive) return <StatusPill tone="neutral">Deactivated</StatusPill>;
  if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) return <StatusPill tone="critical">Locked</StatusPill>;
  if (user.mustChangePassword && user.temporaryPasswordExpiresAt && new Date(user.temporaryPasswordExpiresAt) <= new Date()) {
    return <StatusPill tone="warning">Temporary password expired</StatusPill>;
  }
  if (user.mustChangePassword) return <StatusPill tone="warning">Temporary password</StatusPill>;
  return <StatusPill tone="success">Active</StatusPill>;
}
