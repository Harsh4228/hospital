"use client";

import { Layers } from "lucide-react";
import { CountUp } from "@/shared/components/count-up";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { useDepartments } from "../hooks/use-settings";

// Home page card: how many departments are active. Only for roles that can read settings.
function DepartmentCount() {
  const departments = useDepartments({ page: 1, pageSize: 1, isActive: true });
  return (
    <StatCard
      label="Departments"
      icon={Layers}
      href="/settings/departments"
      loading={departments.isPending}
      value={departments.data ? <CountUp value={departments.data.meta.total} /> : "—"}
      meta="Active in this branch"
    />
  );
}

export function DepartmentCountStat() {
  return usePermission("settings.read") ? <DepartmentCount /> : null;
}
