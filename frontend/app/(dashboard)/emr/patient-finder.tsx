"use client";

import { useRouter } from "next/navigation";
import { PatientPicker } from "@/features/patients";
import { PageHeader } from "@/shared/components/page-header";

// Pick a patient, then open their clinical summary.
export function EmrPatientFinder() {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Clinical summary" description="Find a patient to see their allergies, problems, visits, results and vitals." />
      <PatientPicker title="Whose record?" onPick={(p) => router.push(`/emr/${p.id}`)} />
    </div>
  );
}
