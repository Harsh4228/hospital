import { UserPlus, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { UserCountStat } from "@/features/auth";
import { PatientCountStat, RecentPatientsCard } from "@/features/patients";
import { DepartmentCountStat } from "@/features/settings";
import { StaffCountStat } from "@/features/staff";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { HomeHero } from "@/shared/components/home-hero";
import { ModuleDirectory } from "@/shared/components/module-directory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Home" };

// The staff home page: a welcome with the main actions, today's numbers, the newest patients,
// and every module this role can open. Each feature's card checks its own permission, so a
// role sees only what it may use.
export default function HomePage() {
  return (
    <>
      <HomeHero
        actions={
          <>
            <RequirePermission permission="patients.read" fallback={null}>
              <Link href="/patients" className={buttonClass("secondary")}>
                <UsersRound size={18} aria-hidden /> Find patient
              </Link>
            </RequirePermission>
            <RequirePermission permission="patients.create" fallback={null}>
              <Link href="/patients/new" className={buttonClass("primary")}>
                <UserPlus size={18} aria-hidden /> Register patient
              </Link>
            </RequirePermission>
          </>
        }
      />

      <section aria-label="At a glance" className="grid gap-4 empty:hidden sm:grid-cols-2 xl:grid-cols-4">
        <PatientCountStat />
        <StaffCountStat />
        <DepartmentCountStat />
        <UserCountStat />
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RecentPatientsCard />
        <Alert tone="info" title="Coming next">
          Appointments and the OPD queue, consultations with e-prescriptions, and OPD billing.
        </Alert>
      </div>

      <ModuleDirectory />
    </>
  );
}
