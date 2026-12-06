import type { Metadata } from "next";
import { TheatresPage } from "@/features/ot";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "OT setup" };

export default function Page() {
  return (
    <RequirePermission permission="ot.theatres.manage">
      <TheatresPage />
    </RequirePermission>
  );
}
