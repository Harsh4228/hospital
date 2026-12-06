import type { Metadata } from "next";
import { Suspense } from "react";
import { EmrPatientPage } from "@/features/emr";
import { PatientHeader } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Clinical summary" };

// The id is only known at request time, so it is read inside Suspense.
async function Record({ params }: { params: PageProps<"/emr/[patientId]">["params"] }) {
  const { patientId } = await params;
  return <EmrPatientPage patientId={patientId} banner={<PatientHeader patientId={patientId} />} />;
}

export default function Page({ params }: PageProps<"/emr/[patientId]">) {
  return (
    <RequirePermission permission="emr.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Record params={params} />
      </Suspense>
    </RequirePermission>
  );
}
