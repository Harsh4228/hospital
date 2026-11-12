'use client';

import { useState } from 'react';
import { Skeleton } from '@/shared/components/skeleton';
import { Button } from '@/shared/components/button';
import { Dialog } from '@/shared/components/dialog';
import { Field, Input } from '@/shared/components/field';
import { toast } from '@/shared/lib/toast';
import { useBeds } from '@/features/beds';
import { ipdApi } from '../api/ipd-api';
import type { CreateIpdAdmissionInput } from '../types';

interface AdmitDialogProps {
  open: boolean;
  onClose: () => void;
  onAdmitted: () => void;
  initialPatientId?: string;
  initialDoctorId?: string;
  initialVisitId?: string;
}

function AdmitFormInner({
  onClose,
  onAdmitted,
  initialPatientId = '',
  initialDoctorId = '',
  initialVisitId,
}: Omit<AdmitDialogProps, 'open'>) {
  const [patientId, setPatientId] = useState(initialPatientId);
  const [doctorId, setDoctorId] = useState(initialDoctorId);
  const [selectedBedId, setSelectedBedId] = useState('');
  const [reason, setReason] = useState('');
  const [source, setSource] = useState('DIRECT');
  const [depositRupees, setDepositRupees] = useState('');
  const [depositMode, setDepositMode] = useState<'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER'>('CASH');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: bedsData, isLoading: loadingBeds } = useBeds({ status: 'FREE' });
  const availableBeds = bedsData?.data ?? [];
  const activeBedId = selectedBedId || (availableBeds.length > 0 ? availableBeds[0].id : '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!patientId.trim()) {
      setFormError('Patient ID is required');
      return;
    }
    if (!doctorId.trim()) {
      setFormError('Admitting doctor ID is required');
      return;
    }
    if (!activeBedId) {
      setFormError('Please select an available bed');
      return;
    }
    if (!reason.trim()) {
      setFormError('Admission reason is required');
      return;
    }

    try {
      setSubmitting(true);
      const depositMinor = depositRupees ? Math.round(parseFloat(depositRupees) * 100) : undefined;
      const payload: CreateIpdAdmissionInput = {
        patientId: patientId.trim(),
        admittingDoctorId: doctorId.trim(),
        bedId: activeBedId,
        reason: reason.trim(),
        source,
        sourceVisitId: initialVisitId || undefined,
        depositMinor: depositMinor && depositMinor > 0 ? depositMinor : undefined,
        depositMode: depositMinor && depositMinor > 0 ? depositMode : undefined,
      };

      await ipdApi.admit(payload);
      toast('Patient admitted successfully', 'success');
      onAdmitted();
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to admit patient');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {formError && (
        <div className="rounded-md border border-critical/40 bg-critical-soft p-3 text-sm text-critical">
          {formError}
        </div>
      )}

      <Field label="Patient ID (UUID)" htmlFor="admit-patient-id">
        <Input
          id="admit-patient-id"
          value={patientId}
          onChange={(e) => setPatientId(e.target.value)}
          placeholder="Enter patient ID"
          required
        />
      </Field>

      <Field label="Admitting Doctor ID (UUID)" htmlFor="admit-doctor-id">
        <Input
          id="admit-doctor-id"
          value={doctorId}
          onChange={(e) => setDoctorId(e.target.value)}
          placeholder="Enter doctor user ID"
          required
        />
      </Field>

      <Field label="Assign Bed (Free Beds)" htmlFor="admit-bed-id">
        {loadingBeds ? (
          <Skeleton className="h-10 w-full" />
        ) : availableBeds.length === 0 ? (
          <p className="text-sm text-critical">No free beds currently available in any ward.</p>
        ) : (
          <select
            id="admit-bed-id"
            value={activeBedId}
            onChange={(e) => setSelectedBedId(e.target.value)}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body"
            required
          >
            {availableBeds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.wardName} · {b.code} ({b.bedType})
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field label="Reason for Admission" htmlFor="admit-reason">
        <Input
          id="admit-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Primary diagnosis, symptom, or planned procedure"
          required
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Admission Source" htmlFor="admit-source">
          <select
            id="admit-source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body"
          >
            <option value="DIRECT">Direct / Front Desk</option>
            <option value="OPD">OPD Consultation Advice</option>
            <option value="EMERGENCY">Emergency Department</option>
            <option value="TRANSFER">Transfer In</option>
          </select>
        </Field>

        <Field label="Advance Deposit (₹ Optional)" htmlFor="admit-deposit">
          <Input
            id="admit-deposit"
            type="number"
            min="0"
            step="100"
            value={depositRupees}
            onChange={(e) => setDepositRupees(e.target.value)}
            placeholder="e.g. 5000"
          />
        </Field>
      </div>

      {depositRupees && parseFloat(depositRupees) > 0 && (
        <Field label="Deposit Payment Mode" htmlFor="admit-mode">
          <select
            id="admit-mode"
            value={depositMode}
            onChange={(e) => setDepositMode(e.target.value as 'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER')}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body"
          >
            <option value="CASH">Cash</option>
            <option value="CARD">Debit / Credit Card</option>
            <option value="UPI">UPI</option>
            <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
          </select>
        </Field>
      )}

      <div className="flex justify-end gap-3 pt-3">
        <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={submitting || availableBeds.length === 0}>
          {submitting ? 'Admitting...' : 'Confirm Admission'}
        </Button>
      </div>
    </form>
  );
}

export function AdmitDialog({ open, onClose, onAdmitted, initialPatientId, initialDoctorId, initialVisitId }: AdmitDialogProps) {
  if (!open) return null;
  return (
    <Dialog open={open} onClose={onClose} title="Admit Inpatient">
      <AdmitFormInner
        onClose={onClose}
        onAdmitted={onAdmitted}
        initialPatientId={initialPatientId}
        initialDoctorId={initialDoctorId}
        initialVisitId={initialVisitId}
      />
    </Dialog>
  );
}
