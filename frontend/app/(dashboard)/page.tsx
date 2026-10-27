import type { Metadata } from "next";
import { Alert } from "@/shared/components/alert";
import { Greeting } from "@/shared/components/greeting";
import { QuickLinks } from "@/shared/components/quick-links";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  return (
    <>
      <Greeting />
      <Alert tone="info" title="Hospital is being set up">
        Patients, appointments, OPD and billing arrive in the next phases. For now, admins can fill in the hospital profile,
        departments, services, taxes and staff accounts.
      </Alert>
      <QuickLinks />
    </>
  );
}
