import type { Metadata } from "next";
import { RegisterPatientPage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Register patient" };

export default function Page() {
  return (
    <RequirePermission permission="patients.create">
      <RegisterPatientPage />
    </RequirePermission>
  );
}
