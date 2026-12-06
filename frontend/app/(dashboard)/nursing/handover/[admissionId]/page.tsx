import type { Metadata } from "next";
import { Suspense } from "react";
import { AdmissionHandoverPage } from "@/features/nursing";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";
import { AdmissionPatientBanner } from "../../patient-banner-slot";

export const metadata: Metadata = { title: "Shift handover" };

// The id is only known at request time, so it is read inside Suspense.
async function Handover({ params }: { params: PageProps<"/nursing/handover/[admissionId]">["params"] }) {
  const { admissionId } = await params;
  return <AdmissionHandoverPage admissionId={admissionId} banner={<AdmissionPatientBanner admissionId={admissionId} />} />;
}

export default function Page({ params }: PageProps<"/nursing/handover/[admissionId]">) {
  return (
    <RequirePermission permission="nursing.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Handover params={params} />
      </Suspense>
    </RequirePermission>
  );
}
