'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRightLeft,
  Clock,
  FileCheck,
  FileText,
  Pill,
  Printer,
  Receipt,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/shared/components/button';
import { Dialog } from '@/shared/components/dialog';
import { Field, Input } from '@/shared/components/field';
import { PageHeader } from '@/shared/components/page-header';
import { StatusPill } from '@/shared/components/status-pill';
import { toast } from '@/shared/lib/toast';
import { bedsApi, type BedSummary } from '@/features/beds';
import { ipdApi } from '../api/ipd-api';
import {
  useAdmission,
  useAdmissionBill,
  useAdmissionMedications,
  useAdmissionNotes,
} from '../hooks/use-ipd';
import type {
  CreateIpdDischargeSummaryInput,
  CreateIpdMedicationOrderInput,
  CreateIpdNoteInput,
} from '../types';

export function AdmissionDetailPage({ id }: { id: string }) {
  const [activeTab, setActiveTab] = useState<'notes' | 'mar' | 'bill' | 'discharge'>('notes');

  const { admission, loading, error, refresh } = useAdmission(id);
  const { notes, refresh: refreshNotes } = useAdmissionNotes(id);
  const { medications, refresh: refreshMeds } = useAdmissionMedications(id);
  const { bill, refresh: refreshBill } = useAdmissionBill(id);

  // Transfer Bed Dialog State
  const [transferOpen, setTransferOpen] = useState(false);
  const [availableBeds, setAvailableBeds] = useState<BedSummary[]>([]);
  const [selectedTargetBed, setSelectedTargetBed] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Add Note Dialog State
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteKind, setNoteKind] = useState<'ROUND' | 'PROGRESS' | 'NURSING'>('ROUND');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Order Medication Dialog State
  const [orderOpen, setOrderOpen] = useState(false);
  const [medName, setMedName] = useState('');
  const [medDose, setMedDose] = useState('');
  const [medRoute, setMedRoute] = useState('Oral');
  const [medFreq, setMedFreq] = useState('TDS');
  const [medInstructions, setMedInstructions] = useState('');
  const [medStartDate, setMedStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [savingMed, setSavingMed] = useState(false);

  // Discharge Summary Form State
  const [diag, setDiag] = useState(admission?.dischargeSummary?.finalDiagnosis ?? '');
  const [treatment, setTreatment] = useState(admission?.dischargeSummary?.treatmentGiven ?? '');
  const [condition, setCondition] = useState(admission?.dischargeSummary?.conditionAtDischarge ?? '');
  const [followUp, setFollowUp] = useState(admission?.dischargeSummary?.followUpAdvice ?? '');
  const [medAdvice, setMedAdvice] = useState(admission?.dischargeSummary?.medicinesAdvice ?? '');
  const [savingSummary, setSavingSummary] = useState(false);
  const [discharging, setDischarging] = useState(false);

  // Open Transfer Dialog
  const handleOpenTransfer = async () => {
    try {
      const res = await bedsApi.listBeds({ status: 'FREE' });
      setAvailableBeds(res.data);
      if (res.data.length > 0) setSelectedTargetBed(res.data[0].id);
      setTransferOpen(true);
    } catch {
      setPageError('Could not load free beds');
    }
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTargetBed) return;
    try {
      setTransferring(true);
      await ipdApi.transferBed(id, { toBedId: selectedTargetBed, notes: transferNotes || undefined });
      toast('Patient transferred to new bed successfully', 'success');
      setTransferOpen(false);
      refresh();
      refreshBill();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setTransferring(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      setSavingNote(true);
      const payload: CreateIpdNoteInput = { kind: noteKind, note: noteText.trim() };
      await ipdApi.addNote(id, payload);
      toast('Clinical note added', 'success');
      setNoteText('');
      setNoteOpen(false);
      refreshNotes();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Failed to save note');
    } finally {
      setSavingNote(false);
    }
  };

  const handleMarkNoteError = async (noteId: string) => {
    const reason = window.prompt('Enter reason for marking this note as entered in error:');
    if (!reason || !reason.trim()) return;
    try {
      await ipdApi.markNoteError(id, noteId, { reason: reason.trim() });
      toast('Note marked as error', 'info');
      refreshNotes();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleOrderMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim() || !medDose.trim()) return;
    try {
      setSavingMed(true);
      const payload: CreateIpdMedicationOrderInput = {
        medicine: medName.trim(),
        dose: medDose.trim(),
        route: medRoute,
        frequency: medFreq,
        instructions: medInstructions || undefined,
        startDate: medStartDate,
      };
      await ipdApi.orderMedication(id, payload);
      toast('Medication ordered', 'success');
      setMedName('');
      setMedDose('');
      setOrderOpen(false);
      refreshMeds();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setSavingMed(false);
    }
  };

  const handleRecordDose = async (orderId: string, status: 'GIVEN' | 'HELD' | 'MISSED') => {
    try {
      await ipdApi.recordDose(id, orderId, {
        dueTime: new Date().toISOString(),
        status,
        notes: `Recorded by staff`,
      });
      toast(`Dose marked as ${status}`, 'success');
      refreshMeds();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Failed to record dose');
    }
  };

  const handleStopMed = async (orderId: string) => {
    const reason = window.prompt('Enter reason for stopping this medication:');
    if (!reason || !reason.trim()) return;
    try {
      await ipdApi.stopMedicationOrder(id, orderId, { reason: reason.trim() });
      toast('Medication stopped', 'info');
      refreshMeds();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Failed to stop medication');
    }
  };

  const handleSaveSummary = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingSummary(true);
      const payload: CreateIpdDischargeSummaryInput = {
        finalDiagnosis: diag.trim() || 'Clinically evaluated',
        treatmentGiven: treatment.trim() || 'Medical management in ward',
        conditionAtDischarge: condition.trim() || 'Stable',
        followUpAdvice: followUp || undefined,
        medicinesAdvice: medAdvice || undefined,
      };
      await ipdApi.saveDischargeSummary(id, payload);
      toast('Discharge summary signed and saved', 'success');
      refresh();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Failed to save summary');
    } finally {
      setSavingSummary(false);
    }
  };

  const handleConfirmDischarge = async () => {
    if (!window.confirm('Are you sure you want to finalize discharge? This will release the bed to CLEANING status.')) {
      return;
    }
    try {
      setDischarging(true);
      await ipdApi.discharge(id);
      toast('Patient discharged successfully. Bed released for turnover.', 'success');
      refresh();
      refreshBill();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Discharge failed');
    } finally {
      setDischarging(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-ink-muted">Loading admission chart...</div>;
  }

  if (error || !admission) {
    return (
      <div className="rounded-lg border border-critical/40 bg-critical-soft p-6 text-center text-critical">
        {error || 'Admission not found'}
      </div>
    );
  }

  const isAdmitted = admission.status === 'ADMITTED';

  return (
    <div className="space-y-6">
      <PageHeader
        title={admission.patientName}
        description={`UHID: ${admission.uhid} · Admission: ${admission.admissionNumber}`}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/ipd/${id}/summary/print`}>
              <Button variant="ghost" size="sm">
                <Printer className="mr-2 size-4" />
                Print Summary
              </Button>
            </Link>

            {isAdmitted && (
              <>
                <Button variant="ghost" size="sm" onClick={handleOpenTransfer}>
                  <ArrowRightLeft className="mr-2 size-4" />
                  Transfer Bed
                </Button>

                <Button variant="primary" size="sm" onClick={handleConfirmDischarge} disabled={discharging}>
                  <UserCheck className="mr-2 size-4" />
                  {discharging ? 'Discharging...' : 'Discharge Patient'}
                </Button>
              </>
            )}
          </div>
        }
      />

      {pageError && (
        <div className="rounded-md border border-critical/40 bg-critical-soft p-3 text-sm text-critical">
          {pageError}
        </div>
      )}

      {/* Patient Stay Banner */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-4">
        <div>
          <span className="text-xs text-ink-muted">Assigned Bed</span>
          <p className="text-base font-semibold text-ink">
            {admission.bedCode} <span className="text-xs font-normal text-ink-muted">({admission.wardName} · {admission.roomName})</span>
          </p>
        </div>
        <div>
          <span className="text-xs text-ink-muted">Admitted Date</span>
          <p className="text-sm font-medium text-ink">
            {new Date(admission.admittedAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
        <div>
          <span className="text-xs text-ink-muted">Admitting Doctor</span>
          <p className="text-sm font-medium text-ink">{admission.admittingDoctorName}</p>
        </div>
        <div>
          <span className="text-xs text-ink-muted">Status</span>
          <div>
            <StatusPill tone={isAdmitted ? 'success' : 'neutral'}>
              {isAdmitted ? 'Currently Admitted' : 'Discharged'}
            </StatusPill>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-border">
        {(
          [
            { id: 'notes', label: 'Clinical Notes', icon: FileText, count: notes.length },
            { id: 'mar', label: 'Medications (MAR)', icon: Pill, count: medications.length },
            { id: 'bill', label: 'Running Bill', icon: Receipt },
            { id: 'discharge', label: 'Discharge Summary', icon: FileCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="size-4" />
              {tab.label}
              {'count' in tab && tab.count !== undefined && (
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Clinical Notes */}
      {activeTab === 'notes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-section-title">Ward Rounds & Progress Notes</h3>
            {isAdmitted && (
              <Button variant="primary" size="sm" onClick={() => setNoteOpen(true)}>
                Add Clinical Note
              </Button>
            )}
          </div>

          {notes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-ink-muted">
              No clinical notes recorded yet for this stay.
            </div>
          ) : (
            <div className="space-y-3">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-lg border p-4 transition-all ${
                    n.isEnteredInError
                      ? 'border-border/60 bg-surface-muted/50 opacity-60'
                      : 'border-border bg-surface'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-primary">{n.kind} NOTE</span>
                      <span>·</span>
                      <span>{n.authorName}</span>
                      <span>·</span>
                      <span>
                        {new Date(n.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {!n.isEnteredInError && isAdmitted && (
                      <button
                        type="button"
                        onClick={() => handleMarkNoteError(n.id)}
                        className="text-xs text-critical hover:underline"
                      >
                        Entered in error
                      </button>
                    )}
                  </div>

                  <p className={`mt-2 text-sm text-ink ${n.isEnteredInError ? 'line-through text-ink-muted' : ''}`}>
                    {n.note}
                  </p>

                  {n.isEnteredInError && (
                    <p className="mt-2 text-xs italic text-critical">
                      Marked as error: {n.errorReason}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: MAR */}
      {activeTab === 'mar' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-section-title">Medication Administration Chart (MAR)</h3>
              <p className="text-xs text-ink-muted">Order drugs and log given, held, or missed doses</p>
            </div>
            {isAdmitted && (
              <Button variant="primary" size="sm" onClick={() => setOrderOpen(true)}>
                Order Medication
              </Button>
            )}
          </div>

          {medications.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-ink-muted">
              No medications currently ordered for this inpatient stay.
            </div>
          ) : (
            <div className="space-y-4">
              {medications.map((order) => (
                <div key={order.id} className="rounded-lg border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div>
                      <span className="text-base font-semibold text-ink">{order.medicine}</span>
                      <p className="text-xs text-ink-muted">
                        {order.dose} · {order.route} · {order.frequency} · Started:{' '}
                        {order.startDate}
                      </p>
                      {order.instructions && (
                        <p className="text-xs text-ink-muted">Instructions: {order.instructions}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {order.isStopped ? (
                        <StatusPill tone="neutral">Stopped: {order.stopReason}</StatusPill>
                      ) : (
                        <>
                          <StatusPill tone="success">Active</StatusPill>
                          {isAdmitted && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleStopMed(order.id)}
                              className="text-critical hover:bg-critical-soft"
                            >
                              Stop
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Quick MAR Dose Log */}
                  <div className="pt-3">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Dose Administration History</span>
                      {!order.isStopped && isAdmitted && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleRecordDose(order.id, 'GIVEN')}
                            className="rounded bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-200"
                          >
                            Mark Given Now
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRecordDose(order.id, 'HELD')}
                            className="rounded bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-200"
                          >
                            Hold
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRecordDose(order.id, 'MISSED')}
                            className="rounded bg-rose-100 px-2.5 py-1 text-xs font-medium text-rose-800 hover:bg-rose-200"
                          >
                            Missed
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-2">
                      {(order.doses ?? []).map((d) => (
                        <div
                          key={d.id}
                          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs ${
                            d.status === 'GIVEN'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : d.status === 'HELD'
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-rose-300 bg-rose-50 text-rose-900'
                          }`}
                        >
                          <Clock className="size-3.5" />
                          <span className="font-semibold">{d.status}</span>
                          <span>·</span>
                          <span>
                            {new Date(d.dueTime).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {d.givenByName && <span className="opacity-75">({d.givenByName})</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Running Bill */}
      {activeTab === 'bill' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-section-title">Running Stay Bill</h3>
              <p className="text-xs text-ink-muted">Calculated using midnight crossing day-count rule</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => refreshBill()}>
              Recalculate
            </Button>
          </div>

          {bill && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border border-border bg-surface">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-muted text-xs uppercase text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">Bed & Ward</th>
                      <th className="px-4 py-3">Bed Type</th>
                      <th className="px-4 py-3">Stay Period</th>
                      <th className="px-4 py-3 text-right">Days</th>
                      <th className="px-4 py-3 text-right">Daily Tariff</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {bill.roomCharges.map((rc, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-3 font-medium text-ink">
                          {rc.bedCode} <span className="text-xs text-ink-muted">({rc.wardName})</span>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{rc.bedType}</td>
                        <td className="px-4 py-3 text-xs text-ink-muted">
                          {new Date(rc.from).toLocaleDateString('en-IN')} →{' '}
                          {new Date(rc.to).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-ink">{rc.days}</td>
                        <td className="px-4 py-3 text-right text-ink">
                          ₹{(rc.dailyRateMinor / 100).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-ink">
                          ₹{(rc.amountMinor / 100).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-border bg-surface-muted font-medium text-ink">
                    <tr>
                      <td colSpan={5} className="px-4 py-3 text-right">
                        Total Room Charges:
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-primary">
                        ₹{(bill.roomChargesTotalMinor / 100).toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Discharge Summary */}
      {activeTab === 'discharge' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-section-title">Doctor Discharge Summary</h3>
              <p className="text-xs text-ink-muted">
                Official medical discharge document with diagnosis, treatment, and advice
              </p>
            </div>
            {admission.dischargeSummary && (
              <Link href={`/ipd/${id}/summary/print`}>
                <Button variant="ghost" size="sm">
                  <Printer className="mr-2 size-4" />
                  Print Formal Summary
                </Button>
              </Link>
            )}
          </div>

          <form onSubmit={handleSaveSummary} className="space-y-4 rounded-lg border border-border bg-surface p-5">
            <Field label="Final Diagnosis" htmlFor="discharge-diagnosis">
              <Input
                id="discharge-diagnosis"
                value={diag}
                onChange={(e) => setDiag(e.target.value)}
                placeholder="Confirmed diagnosis on discharge"
                required
              />
            </Field>

            <Field label="Treatment Given / Hospital Course" htmlFor="discharge-treatment">
              <textarea
                id="discharge-treatment"
                value={treatment}
                onChange={(e) => setTreatment(e.target.value)}
                rows={3}
                placeholder="Procedures, major medications given, response to treatment"
                className="w-full rounded-md border border-border bg-surface p-3 text-sm"
                required
              />
            </Field>

            <Field label="Condition at Discharge" htmlFor="discharge-condition">
              <Input
                id="discharge-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                placeholder="e.g. Clinically stable, afebrile, vitals normal"
                required
              />
            </Field>

            <Field label="Discharge Medicines & Dosing Advice" htmlFor="discharge-medicines">
              <textarea
                id="discharge-medicines"
                value={medAdvice}
                onChange={(e) => setMedAdvice(e.target.value)}
                rows={2}
                placeholder="List prescription drugs to be continued at home"
                className="w-full rounded-md border border-border bg-surface p-3 text-sm"
              />
            </Field>

            <Field label="Follow-up Advice & Emergency Precautions" htmlFor="discharge-followup">
              <Input
                id="discharge-followup"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Review in OPD clinic after 7 days, wound care, when to visit ER"
              />
            </Field>

            <div className="flex items-center justify-between pt-3">
              {admission.dischargeSummary ? (
                <p className="text-xs text-ink-muted">
                  Signed by {admission.dischargeSummary.signedByName} on{' '}
                  {new Date(admission.dischargeSummary.signedAt).toLocaleString('en-IN')}
                </p>
              ) : (
                <p className="text-xs text-ink-muted">Summary not yet signed</p>
              )}

              <Button type="submit" variant="primary" disabled={savingSummary}>
                {savingSummary ? 'Signing...' : 'Sign Discharge Summary'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Bed Dialog */}
      <Dialog open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer Patient Bed">
        <form onSubmit={handleConfirmTransfer} className="space-y-4">
          <Field label="Current Bed" htmlFor="current-bed">
            <p id="current-bed" className="text-sm font-semibold text-ink">
              {admission.bedCode} ({admission.wardName})
            </p>
          </Field>

          <Field label="Target Bed (Available Free Beds)" htmlFor="target-bed">
            <select
              id="target-bed"
              value={selectedTargetBed}
              onChange={(e) => setSelectedTargetBed(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body"
              required
            >
              {availableBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.wardName} · {b.code} ({b.bedType})
                </option>
              ))}
            </select>
          </Field>

          <Field label="Transfer Notes (Optional)" htmlFor="transfer-notes">
            <Input
              id="transfer-notes"
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              placeholder="e.g. Stepped down to ward, clinical upgrade to ICU"
            />
          </Field>

          <div className="flex justify-end gap-3 pt-3">
            <Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={transferring || availableBeds.length === 0}>
              {transferring ? 'Transferring...' : 'Confirm Transfer'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Clinical Note Dialog */}
      <Dialog open={noteOpen} onClose={() => setNoteOpen(false)} title="Add Clinical Note">
        <form onSubmit={handleAddNote} className="space-y-4">
          <Field label="Note Kind" htmlFor="note-kind">
            <select
              id="note-kind"
              value={noteKind}
              onChange={(e) => setNoteKind(e.target.value as 'ROUND' | 'PROGRESS' | 'NURSING')}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body"
            >
              <option value="ROUND">Doctor Round Note</option>
              <option value="PROGRESS">Clinical Progress Note</option>
              <option value="NURSING">Nursing Note</option>
            </select>
          </Field>

          <Field label="Note Content" htmlFor="note-text">
            <textarea
              id="note-text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={4}
              placeholder="Vitals, examination findings, interventions, treatment response..."
              className="w-full rounded-md border border-border bg-surface p-3 text-sm"
              required
            />
          </Field>

          <div className="flex justify-end gap-3 pt-3">
            <Button type="button" variant="ghost" onClick={() => setNoteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingNote}>
              {savingNote ? 'Saving...' : 'Add Note'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Order Medication Dialog */}
      <Dialog open={orderOpen} onClose={() => setOrderOpen(false)} title="Order Inpatient Medication">
        <form onSubmit={handleOrderMedication} className="space-y-4">
          <Field label="Medicine Name" htmlFor="order-med-name">
            <Input
              id="order-med-name"
              value={medName}
              onChange={(e) => setMedName(e.target.value)}
              placeholder="e.g. Paracetamol 500mg, Ceftriaxone 1g"
              required
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Dose" htmlFor="order-med-dose">
              <Input
                id="order-med-dose"
                value={medDose}
                onChange={(e) => setMedDose(e.target.value)}
                placeholder="e.g. 500mg, 1 tablet"
                required
              />
            </Field>

            <Field label="Route" htmlFor="order-med-route">
              <select
                id="order-med-route"
                value={medRoute}
                onChange={(e) => setMedRoute(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body"
              >
                <option value="Oral">Oral</option>
                <option value="IV">Intravenous (IV)</option>
                <option value="IM">Intramuscular (IM)</option>
                <option value="SC">Subcutaneous (SC)</option>
                <option value="Inhalation">Inhalation / Nebulization</option>
                <option value="Topical">Topical</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Frequency" htmlFor="order-med-freq">
              <Input
                id="order-med-freq"
                value={medFreq}
                onChange={(e) => setMedFreq(e.target.value)}
                placeholder="e.g. TDS, BD, OD, QID, STAT, SOS"
                required
              />
            </Field>

            <Field label="Start Date" htmlFor="order-med-start">
              <Input
                id="order-med-start"
                type="date"
                value={medStartDate}
                onChange={(e) => setMedStartDate(e.target.value)}
                required
              />
            </Field>
          </div>

          <Field label="Special Instructions (Optional)" htmlFor="order-med-instructions">
            <Input
              id="order-med-instructions"
              value={medInstructions}
              onChange={(e) => setMedInstructions(e.target.value)}
              placeholder="e.g. After food, slow IV infusion over 30 mins"
            />
          </Field>

          <div className="flex justify-end gap-3 pt-3">
            <Button type="button" variant="ghost" onClick={() => setOrderOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingMed}>
              {savingMed ? 'Ordering...' : 'Confirm Order'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
