'use client';

import type { ReactNode } from 'react';
import { useHospital } from '@/features/settings';
import { Alert } from '@/shared/components/alert';
import { PrintLayout } from '@/shared/components/print-layout';
import { PageSkeleton } from '@/shared/components/skeleton';
import { formatDate, formatDateTime } from '@/shared/lib/format';
import { useSessionInfo } from '@/shared/lib/session-context';
import { useAdmission } from '../hooks/use-ipd';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h2 className="border-b border-border pb-1 text-[9pt] font-bold uppercase tracking-wider text-ink-muted">{title}</h2>
      <div className="whitespace-pre-line">{children}</div>
    </section>
  );
}

// The printed discharge summary, as the doctor signed it. Nothing is printed before it is signed.
export function DischargeSummaryPrintPage({ id }: { id: string }) {
  const { hospital: session } = useSessionInfo();
  const { admission, loading, error } = useAdmission(id);
  const hospital = useHospital();

  if (loading || hospital.isPending) return <PageSkeleton />;
  if (error || !admission) {
    return (
      <Alert tone="critical" title="The admission could not load">
        {error}
      </Alert>
    );
  }
  if (hospital.isError) {
    return (
      <Alert tone="critical" title="Hospital details could not load">
        {hospital.error.message}
      </Alert>
    );
  }
  const summary = admission.dischargeSummary;
  if (!summary) {
    return (
      <Alert tone="warning" title="The discharge summary is not signed yet">
        The doctor signs it on the Discharge tab of the stay. Then it can be printed.
      </Alert>
    );
  }

  const tz = session.timezone;
  return (
    <PrintLayout
      hospital={hospital.data}
      title="Discharge summary"
      subtitle={`Admission ${admission.admissionNumber}`}
      backHref={`/ipd/${id}`}
      backLabel="Back to the stay"
    >
      <div className="flex flex-col gap-4 text-[10pt]">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
          <div>
            <dt className="inline font-semibold">Patient: </dt>
            <dd className="inline">{admission.patientName}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">MRN: </dt>
            <dd className="inline font-mono">{admission.uhid}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Admitted: </dt>
            <dd className="inline">{formatDate(admission.admittedAt, tz)}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Discharged: </dt>
            <dd className="inline">{admission.dischargedAt ? formatDate(admission.dischargedAt, tz) : 'Still admitted'}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Ward and bed: </dt>
            <dd className="inline">
              {admission.wardName}, <span className="font-mono">{admission.bedCode}</span>
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">Admitting doctor: </dt>
            <dd className="inline">{admission.admittingDoctorName}</dd>
          </div>
        </dl>

        <Section title="Reason for admission">{admission.reason}</Section>
        <Section title="Final diagnosis">{summary.finalDiagnosis}</Section>
        <Section title="Treatment given">{summary.treatmentGiven}</Section>
        <Section title="Condition at discharge">{summary.conditionAtDischarge}</Section>
        {summary.medicinesAdvice && <Section title="Medicines to continue">{summary.medicinesAdvice}</Section>}
        {summary.followUpAdvice && <Section title="Follow-up advice">{summary.followUpAdvice}</Section>}

        <div className="mt-10 flex justify-end">
          <div className="border-t border-ink pt-2 text-right">
            <p className="font-semibold">{summary.signedByName}</p>
            <p className="text-ink-muted">Signed {formatDateTime(summary.signedAt, tz)}</p>
          </div>
        </div>
      </div>
    </PrintLayout>
  );
}
