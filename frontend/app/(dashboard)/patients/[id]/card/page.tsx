import type { Metadata } from "next";
import { Suspense } from "react";
import { PatientCardPage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Patient card" };

async function Card({ params }: { params: PageProps<"/patients/[id]/card">["params"] }) {
  const { id } = await params;
  return <PatientCardPage patientId={id} />;
}

export default function Page({ params }: PageProps<"/patients/[id]/card">) {
  return (
    <RequirePermission permission="patients.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Card params={params} />
      </Suspense>
    </RequirePermission>
  );
}
