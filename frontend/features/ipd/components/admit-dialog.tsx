'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { BED_TYPE_LABELS, bedSuits, useBeds } from '@/features/beds';
import { PatientPicker, usePatient, type PickedPatient } from '@/features/patients';
import { useStaffList } from '@/features/staff';
import { Alert } from '@/shared/components/alert';
import { Button } from '@/shared/components/button';
import { Dialog } from '@/shared/components/dialog';
import { Field, Input, Select } from '@/shared/components/field';
import { Skeleton } from '@/shared/components/skeleton';
import { applyApiErrors } from '@/shared/lib/forms';
import { toast } from '@/shared/lib/toast';
import { useAdmit } from '../hooks/use-ipd';
import { DEPOSIT_MODES, admitFormSchema, type AdmitFormInput, type AdmitFormValues } from '../schemas/ipd-schemas';

interface AdmitDialogProps {
  open: boolean;
  onClose: () => void;
  onAdmitted: () => void;
  initialPatientId?: string;
  initialDoctorId?: string;
  initialVisitId?: string;
}

const SOURCES: Record<AdmitFormInput['source'], string> = {
  DIRECT: 'Direct, at the desk',
  OPD: 'From an OPD visit',
  EMERGENCY: 'From emergency',
  TRANSFER: 'Transfer from another hospital',
};

const MODE_LABELS: Record<(typeof DEPOSIT_MODES)[number], string> = { CASH: 'Cash', CARD: 'Card', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer' };

// Rendered only while open, so doctors and free beds are read when the desk asks for them.
function AdmitForm({ onClose, onAdmitted, initialPatientId = '', initialDoctorId = '', initialVisitId }: Omit<AdmitDialogProps, 'open'>) {
  const admit = useAdmit();
  const beds = useBeds({ status: 'FREE' });
  // The admitting doctor is a login (a user id): only doctors with a login can be chosen.
  const doctors = useStaffList({ page: 1, pageSize: 100, staffType: 'DOCTOR', isActive: true, sort: 'fullName' });
  const allDoctors = doctors.data?.data ?? [];
  const withLogin = allDoctors.filter((d) => d.userId);
  const withoutLogin = allDoctors.filter((d) => !d.userId);
  const [picked, setPicked] = useState<PickedPatient | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    formState: { errors },
  } = useForm<AdmitFormInput, unknown, AdmitFormValues>({
    resolver: zodResolver(admitFormSchema),
    defaultValues: {
      patientId: initialPatientId,
      admittingDoctorId: initialDoctorId,
      bedId: '',
      reason: '',
      source: initialVisitId ? 'OPD' : 'DIRECT',
      deposit: '',
      depositMode: 'CASH',
    },
  });
  const [patientId, deposit] = useWatch({ control, name: ['patientId', 'deposit'] });
  // Only beds whose ward takes this patient (a female ward is not offered for a man).
  const patient = usePatient(patientId);
  const suitableBeds = (beds.data?.data ?? []).filter((b) => bedSuits(b, patient.data?.gender));
  const choosePatient = (p: PickedPatient | null) => {
    setPicked(p);
    setValue('patientId', p?.id ?? '', { shouldValidate: p !== null });
  };

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    admit.mutate(
      { ...values, sourceVisitId: initialVisitId ?? null },
      {
        onSuccess: (res) => {
          toast(`Admitted to bed ${res.data.bedCode}, admission ${res.data.admissionNumber}`);
          onAdmitted();
          onClose();
        },
        onError: (error) =>
          setFormError(applyApiErrors(error, setError, ['patientId', 'admittingDoctorId', 'bedId', 'reason', 'source', 'depositMode'])),
      },
    );
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Admit patient"
      description="Takes a free bed and opens the running bill. A deposit gets a receipt."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="ipd-admit" disabled={admit.isPending}>
            {admit.isPending ? 'Admitting…' : 'Admit patient'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not admitted">
            {formError}
          </Alert>
        )}
        {/* Outside the form, so Enter in the search box does not submit the admission. */}
        {patientId ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface p-3">
            <p>
              {picked ? (
                <>
                  <span className="font-medium">{picked.fullName}</span> <span className="font-mono text-label text-ink-muted">{picked.mrn}</span>
                </>
              ) : (
                'Patient chosen'
              )}
            </p>
            {!initialPatientId && (
              <Button variant="ghost" size="sm" onClick={() => choosePatient(null)}>
                Change patient
              </Button>
            )}
          </div>
        ) : (
          <div>
            <PatientPicker title="Who is being admitted?" onPick={choosePatient} />
            {errors.patientId && <p className="mt-1 text-caption text-critical">{errors.patientId.message}</p>}
          </div>
        )}
        <form id="ipd-admit" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Admitting doctor"
            htmlFor="admit-doctor"
            required
            error={errors.admittingDoctorId?.message}
            hint={
              doctors.error
                ? 'The list of doctors could not load.'
                : doctors.data && allDoctors.length === 0
                  ? 'No active doctor yet. Add one in Staff.'
                  : doctors.data && withLogin.length === 0
                    ? 'No doctor has a login yet. Create one from the staff profile.'
                    : withoutLogin.length > 0
                      ? `${withoutLogin.length} doctor(s) without a login cannot be chosen until they get one.`
                      : undefined
            }
          >
            {doctors.isPending ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <Select id="admit-doctor" invalid={!!errors.admittingDoctorId} {...register('admittingDoctorId')}>
                <option value="">Choose a doctor</option>
                {withLogin.map((d) => (
                  <option key={d.id} value={d.userId!}>
                    {d.fullName}
                    {d.specialty ? ` (${d.specialty})` : ''}
                  </option>
                ))}
                {withoutLogin.map((d) => (
                  <option key={d.id} value="" disabled>
                    {d.fullName} (no login)
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label="Bed"
            htmlFor="admit-bed"
            required
            error={errors.bedId?.message}
            hint={beds.error ? 'The list of free beds could not load.' : undefined}
          >
            {beds.isPending ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <Select id="admit-bed" invalid={!!errors.bedId} className="font-mono" {...register('bedId')}>
                <option value="">{suitableBeds.length === 0 ? 'No free bed' : 'Choose a free bed'}</option>
                {suitableBeds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.wardName} ({BED_TYPE_LABELS[b.bedType]})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Reason for admission" htmlFor="admit-reason" required error={errors.reason?.message} className="sm:col-span-2">
            <Input id="admit-reason" invalid={!!errors.reason} {...register('reason')} />
          </Field>
          <Field label="Comes from" htmlFor="admit-source" error={errors.source?.message}>
            <Select id="admit-source" {...register('source')}>
              {Object.entries(SOURCES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Advance deposit, ₹ (optional)" htmlFor="admit-deposit" error={errors.deposit?.message}>
            <Input id="admit-deposit" inputMode="decimal" invalid={!!errors.deposit} {...register('deposit')} />
          </Field>
          {deposit.trim() !== '' && (
            <Field label="Deposit paid by" htmlFor="admit-mode" error={errors.depositMode?.message}>
              <Select id="admit-mode" {...register('depositMode')}>
                {DEPOSIT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABELS[m]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form>
      </div>
    </Dialog>
  );
}

export function AdmitDialog({ open, ...props }: AdmitDialogProps) {
  return open ? <AdmitForm {...props} /> : null;
}
