"use client";

import { ChevronRight, UsersRound } from "lucide-react";
import Link from "next/link";
import { Card } from "@/shared/components/card";
import { CountUp } from "@/shared/components/count-up";
import { SkeletonList } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatAge, formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePatientSearch } from "../hooks/use-patients";

const SEX = { MALE: "M", FEMALE: "F", OTHER: "O", UNKNOWN: "Sex unknown" } as const;

// Home page cards from the patients feature. Each shows only to roles that can read patients.

function PatientCount() {
  const patients = usePatientSearch({ page: 1, pageSize: 1 });
  return (
    <StatCard
      label="Patients"
      icon={UsersRound}
      href="/patients"
      loading={patients.isPending}
      value={patients.data ? <CountUp value={patients.data.meta.total} /> : "—"}
      meta="Registered in total"
    />
  );
}

export function PatientCountStat() {
  return usePermission("patients.read") ? <PatientCount /> : null;
}

function RecentPatients() {
  const { hospital } = useSessionInfo();
  const patients = usePatientSearch({ page: 1, pageSize: 5 });
  const showLoading = useMinimumLoading(patients.isPending);
  const list = patients.data?.data ?? [];

  return (
    <Card
      title="Recently registered"
      description="The newest patients at this hospital."
      action={
        <Link href="/patients" className="inline-flex items-center gap-1 text-label font-semibold text-primary hover:underline">
          All patients <ChevronRight size={16} aria-hidden />
        </Link>
      }
    >
      {showLoading || patients.isPending ? (
        <SkeletonList rows={5} label="Loading recent patients…" />
      ) : patients.isError ? (
        <p className="text-critical">{patients.error.message}</p>
      ) : list.length === 0 ? (
        <p className="text-ink-muted">No patients registered yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {list.map((p) => (
            <li key={p.id}>
              <Link href={`/patients/${p.id}`} className="group flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink group-hover:text-primary">{p.fullName}</span>
                  <span className="block text-label text-ink-muted">
                    {SEX[p.gender]} · {formatAge(p.dateOfBirth)}
                    {p.dobIsEstimated && " (est.)"} · <span className="font-mono">{p.mrn}</span>
                  </span>
                </span>
                <span className="font-mono text-caption text-ink-muted">{formatDateTime(p.createdAt, hospital.timezone)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function RecentPatientsCard() {
  return usePermission("patients.read") ? <RecentPatients /> : null;
}
