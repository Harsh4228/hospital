import type { Metadata } from "next";
import { FamilyLinksPage } from "@/features/portal";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Family links" };

export default function Page() {
  return (
    <RequirePermission permission="portal.links.approve">
      <FamilyLinksPage />
    </RequirePermission>
  );
}
