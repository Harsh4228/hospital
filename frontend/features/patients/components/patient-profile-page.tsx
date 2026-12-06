"use client";

import { Camera, IdCard, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePermission } from "@/shared/hooks/use-permission";
import { patientsApi } from "../api/patients-api";
import { PhotoDialog } from "./photo-dialog";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { PatientBanner } from "@/shared/components/patient-banner";
import { PageSkeleton } from "@/shared/components/skeleton";
import { Tabs } from "@/shared/components/tabs";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { ApiError } from "@/shared/lib/api-client";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePatient } from "../hooks/use-patients";
import { BLOOD_GROUP_LABELS, categoryTag } from "../labels";
import { ConsentsTab } from "./consents-tab";
import { DocumentsTab } from "./documents-tab";
import { OverviewTab } from "./overview-tab";
import { TimelineTab, type TimelineSource } from "./timeline-tab";
import { VitalsTab } from "./vitals-tab";

type TabKey = string;

// Tabs other features add to the record (billing, appointments ...), passed in by the page.
export interface PatientTab {
  key: string;
  label: string;
  content: ReactNode;
  // Shown only to roles with this permission.
  permission?: string;
}

const noSubscribe = () => () => {};
// Set by the registration page, to confirm the new MRN once.
const justRegistered = () => new URLSearchParams(window.location.search).has("registered");

export function PatientProfilePage({
  patientId,
  extraTabs = [],
  timelineSources = [],
}: {
  patientId: string;
  extraTabs?: PatientTab[];
  // Other features' events on the timeline (visits, lab orders, stays, bills).
  timelineSources?: TimelineSource[];
}) {
  const patient = usePatient(patientId);
  const { permissions } = useSessionInfo();
  const allowedTabs = extraTabs.filter((t) => !t.permission || permissions.has(t.permission));
  const showLoading = useMinimumLoading(patient.isPending);
  const [tab, setTab] = useState<TabKey>("overview");
  const registered = useSyncExternalStore(noSubscribe, justRegistered, () => false);
  const canEdit = usePermission("patients.update");
  const [takingPhoto, setTakingPhoto] = useState(false);
  const router = useRouter();

  // A record merged into another one: open the record that was kept.
  const mergedInto =
    patient.error instanceof ApiError && patient.error.code === "PATIENT_MERGED" ? (patient.error.details as { mergedIntoId: string }).mergedIntoId : null;
  useEffect(() => {
    if (mergedInto) router.replace(`/patients/${mergedInto}?merged=1`);
  }, [mergedInto, router]);

  if (showLoading || patient.isPending || mergedInto) return <PageSkeleton variant="patient" tabs />;
  if (patient.isError) {
    const missing = patient.error instanceof ApiError && patient.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Patient not found" : "Patient could not load"}>
        {missing ? "Search again from the Patients page." : patient.error.message}
      </Alert>
    );
  }

  const p = patient.data;
  return (
    <>
      <PatientBanner
        fullName={p.fullName}
        gender={p.gender}
        dateOfBirth={p.dateOfBirth}
        dobIsEstimated={p.dobIsEstimated}
        mrn={p.mrn}
        phone={p.phone}
        bloodGroup={p.bloodGroup ? BLOOD_GROUP_LABELS[p.bloodGroup] : null}
        allergies={p.allergies}
        noKnownAllergies={p.noKnownAllergies}
        photoUrl={p.hasPhoto ? patientsApi.photoUrl(p.id, p.version) : null}
        category={categoryTag(p)}
        deceased={p.deceasedAt !== null}
        actions={
          <>
            {canEdit && (
              <button type="button" onClick={() => setTakingPhoto(true)} className={buttonClass("ghost", "sm")}>
                <Camera size={16} aria-hidden /> {p.hasPhoto ? "Change photo" : "Take photo"}
              </button>
            )}
            <Link href={`/patients/${p.id}/card`} className={buttonClass("secondary", "sm")}>
              <IdCard size={16} aria-hidden /> Print card
            </Link>
            <Link href={`/patients/${p.id}/wristband`} className={buttonClass("secondary", "sm")}>
              <Tag size={16} aria-hidden /> Print wristband
            </Link>
          </>
        }
      />
      {canEdit && <PhotoDialog patientId={p.id} patientName={p.fullName} open={takingPhoto} onClose={() => setTakingPhoto(false)} />}
      {registered && (
        <Alert tone="success" title={`Registered as ${p.mrn}`}>
          Print the patient card, and record allergies before the consultation.
        </Alert>
      )}
      <Tabs<TabKey>
        label="Patient record"
        active={tab}
        onChange={setTab}
        tabs={[
          { key: "overview", label: "Overview", content: <OverviewTab patient={p} /> },
          { key: "vitals", label: "Vitals", content: <VitalsTab patientId={p.id} /> },
          { key: "documents", label: "Documents", content: <DocumentsTab patientId={p.id} /> },
          { key: "consents", label: "Consents", content: <ConsentsTab patientId={p.id} patientName={p.fullName} /> },
          ...allowedTabs.map(({ key, label, content }) => ({ key, label, content })),
          { key: "timeline", label: "Timeline", content: <TimelineTab patientId={p.id} sources={timelineSources} /> },
        ]}
      />
    </>
  );
}
