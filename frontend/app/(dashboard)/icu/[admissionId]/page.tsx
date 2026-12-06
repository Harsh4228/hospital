import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";
import { IcuFlowsheet } from "./patient-header";

export const metadata: Metadata = { title: "ICU flowsheet" };

// The id is only known at request time, so it is read inside Suspense.
async function Sheet({ params }: { params: PageProps<"/icu/[admissionId]">["params"] }) {
  const { admissionId } = await params;
  return <IcuFlowsheet admissionId={admissionId} />;
}

export default function Page({ params }: PageProps<"/icu/[admissionId]">) {
  return (
    <RequirePermission permission="icu.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Sheet params={params} />
      </Suspense>
    </RequirePermission>
  );
}
