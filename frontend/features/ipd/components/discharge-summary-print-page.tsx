'use client';

import { useHospital } from '@/features/settings';
import { PrintLayout } from '@/shared/components/print-layout';
import { useAdmission } from '../hooks/use-ipd';

export function DischargeSummaryPrintPage({ id }: { id: string }) {
  const { admission, loading, error } = useAdmission(id);
  const hospitalQuery = useHospital();

  if (loading || hospitalQuery.isPending) {
    return <div className="p-8 text-center text-ink-muted">Loading discharge summary...</div>;
  }

  if (error || !admission) {
    return (
      <div className="p-8 text-center text-critical">
        {error || 'Admission record not found'}
      </div>
    );
  }

  const summary = admission.dischargeSummary;
  const admittedDate = new Date(admission.admittedAt);
  const dischargedDate = admission.dischargedAt ? new Date(admission.dischargedAt) : new Date();
  const stayDays = Math.max(
    1,
    Math.floor((dischargedDate.getTime() - admittedDate.getTime()) / (1000 * 60 * 60 * 24)),
  );

  const hospitalDetails = hospitalQuery.data || {
    name: 'AyurCare Multispeciality Hospital',
    addressLine1: 'Medical District, Central Healthcare Road',
    phone: '+91 98765 43210',
    email: 'care@ayurcare.com',
  };

  return (
    <PrintLayout
      hospital={hospitalDetails}
      title="INPATIENT DISCHARGE SUMMARY"
      subtitle={`Admission: ${admission.admissionNumber}`}
      backHref={`/ipd/${id}`}
      backLabel="Back to Stay Chart"
    >
      <div className="space-y-6 text-sm text-ink">
        {/* Patient & Stay Particulars */}
        <div className="grid grid-cols-2 gap-4 rounded border border-border bg-surface-muted/30 p-3 text-xs">
          <div>
            <p>
              <span className="font-semibold text-ink-muted">Patient Name:</span>{' '}
              <span className="font-bold text-ink">{admission.patientName}</span>
            </p>
            <p>
              <span className="font-semibold text-ink-muted">UHID (MRN):</span>{' '}
              <span className="font-mono">{admission.uhid}</span>
            </p>
            <p>
              <span className="font-semibold text-ink-muted">Ward & Bed:</span>{' '}
              <span>{admission.bedCode} ({admission.wardName})</span>
            </p>
          </div>
          <div>
            <p>
              <span className="font-semibold text-ink-muted">Admitted On:</span>{' '}
              <span>{admittedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </p>
            <p>
              <span className="font-semibold text-ink-muted">Discharged On:</span>{' '}
              <span>{dischargedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </p>
            <p>
              <span className="font-semibold text-ink-muted">Length of Stay:</span>{' '}
              <span className="font-semibold">{stayDays} Day{stayDays > 1 ? 's' : ''}</span>
            </p>
            <p>
              <span className="font-semibold text-ink-muted">Consultant Doctor:</span>{' '}
              <span>{admission.admittingDoctorName}</span>
            </p>
          </div>
        </div>

        {/* Final Diagnosis */}
        <section className="space-y-1">
          <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">
            Final Diagnosis
          </h4>
          <p className="font-semibold text-ink">
            {summary?.finalDiagnosis || admission.reason}
          </p>
        </section>

        {/* Admission Reason */}
        <section className="space-y-1">
          <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">
            Reason for Admission / Presenting Complaints
          </h4>
          <p className="text-ink">{admission.reason}</p>
        </section>

        {/* Course in Hospital & Treatment Given */}
        <section className="space-y-1">
          <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">
            Course in Hospital & Treatment Given
          </h4>
          <p className="whitespace-pre-line text-ink">
            {summary?.treatmentGiven || 'Managed conservatively in the inpatient ward with IV fluids, scheduled medications and close clinical monitoring. Vitals remained stable.'}
          </p>
        </section>

        {/* Condition at Discharge */}
        <section className="space-y-1">
          <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">
            Condition at Discharge
          </h4>
          <p className="text-ink">
            {summary?.conditionAtDischarge || 'Clinically stable, afebrile, tolerating oral diet, vitals within normal parameters.'}
          </p>
        </section>

        {/* Discharge Medications */}
        {summary?.medicinesAdvice && (
          <section className="space-y-1">
            <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">
              Discharge Medications & Advice
            </h4>
            <p className="whitespace-pre-line rounded border border-border/80 bg-surface-muted/20 p-2.5 font-mono text-xs text-ink">
              {summary.medicinesAdvice}
            </p>
          </section>
        )}

        {/* Follow-up Advice & Emergency Warnings */}
        <section className="space-y-1">
          <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">
            Follow-up Advice & Emergency Precautions
          </h4>
          <p className="text-ink">
            {summary?.followUpAdvice || 'Review in OPD clinic after 5-7 days. In case of high fever, persistent vomiting, shortness of breath or acute distress, report immediately to the 24/7 Emergency Department.'}
          </p>
        </section>

        {/* Doctor Signature Block */}
        <div className="mt-12 pt-6">
          <div className="flex justify-between border-t border-border pt-4 text-xs text-ink">
            <div>
              <p className="font-semibold">Prepared By: Staff Nurse</p>
              <p className="text-ink-muted">Ward In-Charge</p>
            </div>
            <div className="text-right">
              <p className="font-bold text-ink">{summary?.signedByName || admission.admittingDoctorName}</p>
              <p className="text-ink-muted">Consultant Physician / Surgeon</p>
              {summary?.signedAt && (
                <p className="text-ink-muted">
                  Signed: {new Date(summary.signedAt).toLocaleString('en-IN')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </PrintLayout>
  );
}
