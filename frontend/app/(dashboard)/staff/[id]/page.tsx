import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffProfilePage } from "@/features/staff";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Staff member" };

async function Profile({ params }: { params: PageProps<"/staff/[id]">["params"] }) {
  const { id } = await params;
  return <StaffProfilePage staffId={id} />;
}

export default function Page({ params }: PageProps<"/staff/[id]">) {
  return (
    <RequirePermission permission="staff.read">
      <Suspense fallback={<PageSkeleton />}>
        <Profile params={params} />
      </Suspense>
    </RequirePermission>
  );
}
