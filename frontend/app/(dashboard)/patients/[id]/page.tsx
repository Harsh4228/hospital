import type { Metadata } from "next";
import { Suspense } from "react";
import { PatientProfilePage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Patient" };

// The id is only known at request time, so it is read inside Suspense.
async function Profile({ params }: { params: PageProps<"/patients/[id]">["params"] }) {
  const { id } = await params;
  return <PatientProfilePage patientId={id} />;
}

export default function Page({ params }: PageProps<"/patients/[id]">) {
  return (
    <RequirePermission permission="patients.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Profile params={params} />
      </Suspense>
    </RequirePermission>
  );
}
