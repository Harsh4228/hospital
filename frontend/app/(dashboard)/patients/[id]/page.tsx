import type { Metadata } from "next";
import { Suspense } from "react";
import { PatientAppointmentsTab } from "@/features/appointments";
import { BillingTimelineSource, PatientBillingTab, PatientServicesTab } from "@/features/billing";
import { IpdTimelineSource } from "@/features/ipd";
import { LabTimelineSource, PatientLabTab } from "@/features/lab";
import { OpdTimelineSource, PatientOpdTab } from "@/features/opd";
import { PatientPharmacyTab, PharmacyTimelineSource } from "@/features/pharmacy";
import { PatientProfilePage } from "@/features/patients";
import { PatientLinkTab } from "@/features/portal";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Patient" };

// Records other features add to the patient's timeline; each shows only to roles that may see it.
const TIMELINE_SOURCES = [OpdTimelineSource, LabTimelineSource, PharmacyTimelineSource, IpdTimelineSource, BillingTimelineSource];

// The id is only known at request time, so it is read inside Suspense. Other features add
// their tabs to the record; each shows only to roles allowed to see it.
async function Profile({ params }: { params: PageProps<"/patients/[id]">["params"] }) {
  const { id } = await params;
  return (
    <PatientProfilePage
      patientId={id}
      timelineSources={TIMELINE_SOURCES}
      extraTabs={[
        { key: "appointments", label: "Appointments", permission: "appointments.read", content: <PatientAppointmentsTab patientId={id} /> },
        { key: "opd", label: "OPD visits", permission: "opd.visits.list", content: <PatientOpdTab patientId={id} /> },
        { key: "lab", label: "Lab orders", permission: "lab.read", content: <PatientLabTab patientId={id} /> },
        { key: "pharmacy", label: "Pharmacy", permission: "pharmacy.read", content: <PatientPharmacyTab patientId={id} /> },
        { key: "billing", label: "Bills and payments", permission: "billing.read", content: <PatientBillingTab patientId={id} /> },
        { key: "services", label: "Services used", permission: "billing.read", content: <PatientServicesTab patientId={id} /> },
        { key: "link", label: "Patient link", permission: "portal.links.manage", content: <PatientLinkTab patientId={id} /> },
      ]}
    />
  );
}

export default function Page({ params }: PageProps<"/patients/[id]">) {
  return (
    <RequirePermission permission="patients.read">
      <Suspense fallback={<PageSkeleton variant="patient" tabs />}>
        <Profile params={params} />
      </Suspense>
    </RequirePermission>
  );
}
