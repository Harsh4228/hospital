import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalPage } from "@/features/portal";
import { PageSkeleton } from "@/shared/components/skeleton";

// The page a patient opens from a link the hospital shared (see proxy.ts): no staff login, and
// kept out of search engines.
export const metadata: Metadata = { title: "Your bills and appointments", robots: { index: false, follow: false } };

async function Portal({ params }: { params: PageProps<"/my/[token]">["params"] }) {
  const { token } = await params;
  return <PortalPage token={token} />;
}

export default function Page({ params }: PageProps<"/my/[token]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Portal params={params} />
    </Suspense>
  );
}
