import type { Metadata } from "next";
import { Suspense } from "react";
import { AdmissionDietPage } from "@/features/diet";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";
import { AdmissionPatientBanner } from "./patient-banner-slot";

export const metadata: Metadata = { title: "Diet" };

// The id is only known at request time, so it is read inside Suspense.
async function Diet({ params }: { params: Promise<{ admissionId: string }> }) {
  const { admissionId } = await params;
  return <AdmissionDietPage admissionId={admissionId} banner={<AdmissionPatientBanner admissionId={admissionId} />} />;
}

export default function Page({ params }: { params: Promise<{ admissionId: string }> }) {
  return (
    <RequirePermission permission="diet.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Diet params={params} />
      </Suspense>
    </RequirePermission>
  );
}
