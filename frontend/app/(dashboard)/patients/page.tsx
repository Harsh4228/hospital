import type { Metadata } from "next";
import { PatientsPage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Patients" };

export default function Page() {
  return (
    <RequirePermission permission="patients.read">
      <PatientsPage />
    </RequirePermission>
  );
}
