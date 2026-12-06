import type { Metadata } from "next";
import { DuplicatesPage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Possible duplicate patients" };

export default function Page() {
  return (
    <RequirePermission permission="patients.merge">
      <DuplicatesPage />
    </RequirePermission>
  );
}
