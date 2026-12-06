import type { Metadata } from "next";
import { ControlledRegisterPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Controlled drug register" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.register.read">
      <ControlledRegisterPage />
    </RequirePermission>
  );
}
