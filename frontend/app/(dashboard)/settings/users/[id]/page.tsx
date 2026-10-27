import type { Metadata } from "next";
import { Suspense } from "react";
import { UserActivity } from "@/features/audit";
import { UserDetailPage } from "@/features/auth";
import { LinkedStaffCard } from "@/features/staff";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "User" };

// The page brings the features together: the account (auth), the person's staff profile (staff)
// and what they did (audit). Each part shows only if the viewer's role allows it.
async function Detail({ params }: { params: PageProps<"/settings/users/[id]">["params"] }) {
  const { id } = await params;
  return (
    <UserDetailPage
      userId={id}
      linkedStaff={<LinkedStaffCard userId={id} />}
      activity={
        <RequirePermission permission="audit.read" fallback={null}>
          <UserActivity userId={id} />
        </RequirePermission>
      }
    />
  );
}

export default function Page({ params }: PageProps<"/settings/users/[id]">) {
  return (
    <RequirePermission permission="users.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
