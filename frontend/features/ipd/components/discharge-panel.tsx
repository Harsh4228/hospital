'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { Alert } from '@/shared/components/alert';
import { Button, buttonClass } from '@/shared/components/button';
import { DetailList, DetailRow } from '@/shared/components/detail-list';
import { Field, Input } from '@/shared/components/field';
import { ContentSkeleton } from '@/shared/components/skeleton';
import { StatusPill } from '@/shared/components/status-pill';
import { usePermission } from '@/shared/hooks/use-permission';
import { ApiError } from '@/shared/lib/api-client';
import { formatDateTime, formatMoney } from '@/shared/lib/format';
import { applyApiErrors } from '@/shared/lib/forms';
import { useSessionInfo } from '@/shared/lib/session-context';
import { toast } from '@/shared/lib/toast';
import { useAdmissionBill, useDischarge, useFinaliseStayBill, useSaveDischargeSummary } from '../hooks/use-ipd';
import {
  dischargeFormSchema,
  dischargeSummaryFormSchema,
  type DischargeFormInput,
  type DischargeFormValues,
  type DischargeSummaryFormInput,
  type DischargeSummaryFormValues,
} from '../schemas/ipd-schemas';
import type { IpdAdmissionDetail, IpdRunningBillDetail } from '../types';
import { StayBillTotals } from './stay-bill-panel';

const textareaClass = 'w-full rounded-sm border border-border-strong bg-surface px-3 py-2 text-body text-ink';

type Summary = NonNullable<IpdAdmissionDetail['dischargeSummary']>;

function SummaryForm({ admission }: { admission: IpdAdmissionDetail }) {
  const save = useSaveDischargeSummary(admission.id);
  const [formError, setFormError] = useState<string | null>(null);
  const signed = admission.dischargeSummary;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<DischargeSummaryFormInput, unknown, DischargeSummaryFormValues>({
    resolver: zodResolver(dischargeSummaryFormSchema),
    defaultValues: {
      finalDiagnosis: signed?.finalDiagnosis ?? '',
      treatmentGiven: signed?.treatmentGiven ?? '',
      conditionAtDischarge: signed?.conditionAtDischarge ?? '',
      medicinesAdvice: signed?.medicinesAdvice ?? '',
      followUpAdvice: signed?.followUpAdvice ?? '',
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(values, {
      onSuccess: () => toast('Discharge summary signed'),
      onError: (error) => setFormError(applyApiErrors(error, setError, ['finalDiagnosis', 'treatmentGiven', 'conditionAtDischarge', 'medicinesAdvice', 'followUpAdvice'])),
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError && (
        <Alert tone="critical" title="The summary was not saved">
          {formError}
        </Alert>
      )}
      <Field label="Final diagnosis" htmlFor="discharge-diagnosis" required error={errors.finalDiagnosis?.message}>
        <Input id="discharge-diagnosis" invalid={Boolean(errors.finalDiagnosis)} {...register('finalDiagnosis')} />
      </Field>
      <Field label="Treatment given" htmlFor="discharge-treatment" required error={errors.treatmentGiven?.message}>
        <textarea id="discharge-treatment" rows={3} className={textareaClass} aria-invalid={Boolean(errors.treatmentGiven) || undefined} {...register('treatmentGiven')} />
      </Field>
      <Field label="Condition at discharge" htmlFor="discharge-condition" required error={errors.conditionAtDischarge?.message}>
        <Input id="discharge-condition" invalid={Boolean(errors.conditionAtDischarge)} {...register('conditionAtDischarge')} />
      </Field>
      <Field label="Medicines to continue" htmlFor="discharge-medicines" error={errors.medicinesAdvice?.message}>
        <textarea id="discharge-medicines" rows={2} className={textareaClass} {...register('medicinesAdvice')} />
      </Field>
      <Field label="Follow-up advice" htmlFor="discharge-followup" error={errors.followUpAdvice?.message}>
        <Input id="discharge-followup" {...register('followUpAdvice')} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SignedBy summary={signed} />
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Signing…' : signed ? 'Sign the changed summary' : 'Sign summary'}
        </Button>
      </div>
    </form>
  );
}

function SignedBy({ summary }: { summary: Summary | undefined }) {
  const { hospital } = useSessionInfo();
  if (!summary) return <p className="text-caption text-ink-muted">Not signed yet.</p>;
  return (
    <p className="text-caption text-ink-muted">
      Signed by {summary.signedByName} on {formatDateTime(summary.signedAt, hospital.timezone)}
    </p>
  );
}

function SummaryView({ summary }: { summary: Summary }) {
  return (
    <div className="flex flex-col gap-2">
      <DetailList>
        <DetailRow label="Final diagnosis">{summary.finalDiagnosis}</DetailRow>
        <DetailRow label="Treatment given">
          <span className="whitespace-pre-line">{summary.treatmentGiven}</span>
        </DetailRow>
        <DetailRow label="Condition at discharge">{summary.conditionAtDischarge}</DetailRow>
        <DetailRow label="Medicines to continue">
          {summary.medicinesAdvice && <span className="whitespace-pre-line">{summary.medicinesAdvice}</span>}
        </DetailRow>
        <DetailRow label="Follow-up advice">{summary.followUpAdvice}</DetailRow>
      </DetailList>
      <SignedBy summary={summary} />
    </div>
  );
}

// UNPAID_BALANCE carries the balance the API found; it can be more than the screen showed.
function unpaidFrom(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.code !== 'UNPAID_BALANCE') return null;
  const due = (error.details as { dueMinor?: unknown } | null)?.dueMinor;
  return typeof due === 'number' ? due : null;
}

function Clearance({ admission, bill }: { admission: IpdAdmissionDetail; bill: IpdRunningBillDetail }) {
  const { hospital } = useSessionInfo();
  const finalise = useFinaliseStayBill(admission.id);
  const discharge = useDischarge(admission.id);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverDue, setServerDue] = useState<number | null>(null);
  const balanceDue = Math.max(bill.balanceDueMinor, serverDue ?? 0);
  const signed = Boolean(admission.dischargeSummary);
  const billFinal = bill.billStatus === 'FINAL';
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<DischargeFormInput, unknown, DischargeFormValues>({
    resolver: zodResolver(dischargeFormSchema),
    defaultValues: { balanceDueMinor: 0, unpaidReason: '' },
  });

  const makeFinalBill = () => {
    setFormError(null);
    finalise.mutate(admission.version, {
      onSuccess: ({ data }) => toast(`Final bill ${data.billNumber} made`),
      onError: (error) => setFormError(error.message),
    });
  };

  const submit = handleSubmit((values) => {
    setFormError(null);
    discharge.mutate(
      { version: admission.version, unpaidReason: values.unpaidReason },
      {
        onSuccess: () => toast('Patient discharged. The bed is now being cleaned.'),
        onError: (error) => {
          const due = unpaidFrom(error);
          if (due !== null) setServerDue(due);
          setFormError(applyApiErrors(error, setError, ['unpaidReason']));
        },
      },
    );
  });
  const onDischarge = (event: React.FormEvent<HTMLFormElement>) => {
    setValue('balanceDueMinor', balanceDue);
    return submit(event);
  };

  return (
    <form onSubmit={onDischarge} noValidate className="flex flex-col gap-4">
      <ol className="grid gap-2 text-body">
        <li className="flex items-center justify-between gap-3">
          <span>1. Discharge summary</span>
          <StatusPill tone={signed ? 'success' : 'warning'}>{signed ? 'Signed' : 'Not signed'}</StatusPill>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>2. Final bill, with room charges and the deposit used</span>
          {/* Discharging makes the final bill if no one has yet. */}
          <StatusPill tone={billFinal ? 'success' : 'warning'}>{billFinal ? `Final: ${bill.billNumber}` : 'Not made yet'}</StatusPill>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>3. Balance</span>
          {billFinal ? (
            <StatusPill tone={balanceDue > 0 ? 'critical' : 'success'}>
              {balanceDue > 0 ? `${formatMoney(balanceDue, hospital.currency)} unpaid` : 'Paid in full'}
            </StatusPill>
          ) : (
            // Before the final bill the total can still change: an estimate, not "paid".
            <StatusPill tone={balanceDue > 0 ? 'warning' : 'neutral'}>
              {balanceDue > 0 ? `About ${formatMoney(balanceDue, hospital.currency)} to pay` : 'Covered by the deposit'}
            </StatusPill>
          )}
        </li>
      </ol>

      <StayBillTotals bill={bill} />

      {formError && (
        <Alert tone="critical" title="The patient was not discharged">
          {formError}
        </Alert>
      )}

      {!signed && (
        <Alert tone="info" title="Sign the discharge summary first">
          The doctor signs the summary before the final bill is made.
        </Alert>
      )}

      {balanceDue > 0 && (
        <>
          <Alert tone="critical" title={`${formatMoney(balanceDue, hospital.currency)} is still unpaid`}>
            Take the payment at billing, or record why the patient is cleared anyway. The reason is kept in the audit log.
            {bill.billId && (
              <>
                {' '}
                <Link href={`/billing/${bill.billId}`} className="font-medium text-primary underline">
                  Open the bill
                </Link>
              </>
            )}
          </Alert>
          <Field label="Reason to clear with a balance unpaid" htmlFor="discharge-unpaid-reason" required error={errors.unpaidReason?.message}>
            <textarea
              id="discharge-unpaid-reason"
              rows={2}
              className={textareaClass}
              aria-invalid={Boolean(errors.unpaidReason) || undefined}
              {...register('unpaidReason')}
            />
          </Field>
        </>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {!billFinal && (
          <Button variant="secondary" onClick={makeFinalBill} disabled={!signed || finalise.isPending}>
            {finalise.isPending ? 'Making bill…' : 'Make final bill'}
          </Button>
        )}
        <Button type="submit" disabled={!signed || discharge.isPending}>
          {discharge.isPending ? 'Discharging…' : 'Discharge patient'}
        </Button>
      </div>
    </form>
  );
}

function Discharged({ admission, depositHeldMinor }: { admission: IpdAdmissionDetail; depositHeldMinor: number }) {
  const { hospital } = useSessionInfo();
  return (
    <>
      <Alert tone={admission.dischargeReason ? 'warning' : 'success'} title={`Discharged on ${formatDateTime(admission.dischargedAt, hospital.timezone)}`}>
        {admission.dischargeReason ? `Cleared with a balance unpaid: ${admission.dischargeReason}` : 'The bill was paid in full.'}
      </Alert>
      {/* Money the hospital still holds for someone who has left: easy to forget at the desk. */}
      {depositHeldMinor > 0 && (
        <Alert tone="warning" title={`${formatMoney(depositHeldMinor, hospital.currency)} of the deposit is still held`}>
          Refund it to the patient from the Bills and payments tab of{' '}
          <Link href={`/patients/${admission.patientId}`} className="font-medium text-primary underline">
            their record
          </Link>
          .
        </Alert>
      )}
    </>
  );
}

// The Discharge tab, in the order the hospital follows: signed summary, final bill, deposit
// applied, clearance. Clearing releases the bed to cleaning.
export function DischargePanel({ admission }: { admission: IpdAdmissionDetail }) {
  const canSign = usePermission('ipd.discharge.summary');
  const canClear = usePermission('ipd.discharge.clear');
  const { bill, loading } = useAdmissionBill(admission.id);
  const admitted = admission.status === 'ADMITTED';

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4" aria-labelledby="discharge-summary-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="discharge-summary-title" className="text-section-title">
            Discharge summary
          </h2>
          {admission.dischargeSummary && (
            <Link href={`/ipd/${admission.id}/summary/print`} className={buttonClass('secondary', 'sm')}>
              Print summary
            </Link>
          )}
        </div>
        {admitted && canSign ? (
          <SummaryForm admission={admission} />
        ) : admission.dischargeSummary ? (
          <SummaryView summary={admission.dischargeSummary} />
        ) : (
          <p className="text-ink-muted">Not signed yet. A doctor signs the summary.</p>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4" aria-labelledby="discharge-clearance-title">
        <h2 id="discharge-clearance-title" className="text-section-title">
          Bill and clearance
        </h2>
        {!admitted ? (
          <Discharged admission={admission} depositHeldMinor={bill?.depositBalanceMinor ?? 0} />
        ) : loading || !bill ? (
          <ContentSkeleton />
        ) : canClear ? (
          <Clearance admission={admission} bill={bill} />
        ) : (
          <>
            <StayBillTotals bill={bill} />
            <p className="text-caption text-ink-muted">Billing or the ward in-charge makes the final bill and clears the patient.</p>
          </>
        )}
      </section>
    </div>
  );
}
