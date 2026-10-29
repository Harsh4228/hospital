"use client";

import { Users } from "lucide-react";
import { CountUp } from "@/shared/components/count-up";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { useUsers } from "../hooks/use-auth";

// Home page card: how many logins are active. Only for roles that can read users.
function UserCount() {
  const users = useUsers({ page: 1, pageSize: 1, isActive: true });
  return (
    <StatCard
      label="Users"
      icon={Users}
      href="/settings/users"
      loading={users.isPending}
      value={users.data ? <CountUp value={users.data.meta.total} /> : "—"}
      meta="Active logins"
    />
  );
}

export function UserCountStat() {
  return usePermission("users.read") ? <UserCount /> : null;
}
