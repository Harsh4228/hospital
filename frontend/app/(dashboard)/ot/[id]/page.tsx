import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";
import { OtSurgery } from "./patient-header";

export const metadata: Metadata = { title: "Surgery" };

// The id is only known at request time, so it is read inside Suspense.
async function Surgery({ params }: { params: PageProps<"/ot/[id]">["params"] }) {
  const { id } = await params;
  return <OtSurgery surgeryId={id} />;
}

export default function Page({ params }: PageProps<"/ot/[id]">) {
  return (
    <RequirePermission permission="ot.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Surgery params={params} />
      </Suspense>
    </RequirePermission>
  );
}
