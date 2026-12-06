'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus, RefreshCw, UserCheck, Users } from 'lucide-react';
import { Alert } from '@/shared/components/alert';
import { Button, buttonClass } from '@/shared/components/button';
import { DataTable, type Column } from '@/shared/components/data-table';
import { PageHeader } from '@/shared/components/page-header';
import { SearchInput } from '@/shared/components/search-input';
import { StatCard } from '@/shared/components/stat-card';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { formatDateTime } from '@/shared/lib/format';
import { useSessionInfo } from '@/shared/lib/session-context';
import { StatusPill } from '@/shared/components/status-pill';
import { useAdmissions } from '../hooks/use-ipd';
import type { IpdAdmissionStatus, IpdAdmissionSummary } from '../types';
import { AdmitDialog } from './admit-dialog';

export function AdmissionListPage() {
  const { hospital } = useSessionInfo();
  const [statusFilter, setStatusFilter] = useState<'ALL' | IpdAdmissionStatus>('ADMITTED');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;
  const [admitOpen, setAdmitOpen] = useState(false);

  const term = useDebouncedValue(search.trim());
  const { admissions, total, busy, loading, error, refresh } = useAdmissions({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    search: term || undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  // The counts are for the whole hospital, whatever the list below is filtered to: one row
  // each is enough, the total comes with it.
  const admitted = useAdmissions({ status: 'ADMITTED', pageSize: 1 });
  const discharged = useAdmissions({ status: 'DISCHARGED', pageSize: 1 });

  const columns: Column<IpdAdmissionSummary>[] = [
    {
      key: 'patient',
      header: 'Patient',
      cell: (r: IpdAdmissionSummary) => (
        <Link href={`/ipd/${r.id}`} className="font-semibold text-primary hover:underline">
          {r.patientName}
        </Link>
      ),
    },
    {
      key: 'admittedAt',
      header: 'Admitted',
      cell: (r: IpdAdmissionSummary) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(r.admittedAt, hospital.timezone)}</span>,
    },
    {
      key: 'bed',
      header: 'Bed',
      cell: (r: IpdAdmissionSummary) => (
        <div>
          <span className="font-medium text-ink">{r.bedCode}</span>
          <p className="text-xs text-ink-muted">{r.wardName}</p>
        </div>
      ),
    },
    {
      key: 'doctor',
      header: 'Doctor',
      cell: (r: IpdAdmissionSummary) => <span className="text-sm text-ink">{r.admittingDoctorName}</span>,
    },
    {
      key: 'reason',
      header: 'Reason',
      cell: (r: IpdAdmissionSummary) => <span className="line-clamp-1 text-sm text-ink-muted">{r.reason}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      cell: (r: IpdAdmissionSummary) => (
        <StatusPill tone={r.status === 'ADMITTED' ? 'success' : 'neutral'}>
          {r.status === 'ADMITTED' ? 'Admitted' : 'Discharged'}
        </StatusPill>
      ),
    },
    {
      key: 'actions',
      header: '',
      className: 'text-right',
      cell: (r: IpdAdmissionSummary) => (
        <Link href={`/ipd/${r.id}`} className={buttonClass('ghost', 'sm')}>
          Open
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inpatients"
        description="Who is admitted, their notes and medicines, and discharge"
        actions={
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => refresh()}>
              <RefreshCw className="mr-2 size-4" />
              Refresh
            </Button>
            <Button variant="primary" onClick={() => setAdmitOpen(true)}>
              <Plus className="mr-2 size-4" />
              Admit patient
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          label="Admitted now"
          value={admitted.total}
          loading={admitted.loading}
          meta="Patients in a bed"
          icon={Users}
        />
        <StatCard
          label="Discharged"
          value={discharged.total}
          loading={discharged.loading}
          meta="Completed inpatient stays"
          icon={UserCheck}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            label="Search admissions"
            placeholder="Patient, MRN or admission number"
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
          />

          <div className="flex rounded-md border border-border p-1">
            {(['ADMITTED', 'DISCHARGED', 'ALL'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setStatusFilter(s);
                  setPage(1);
                }}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === s ? 'bg-primary text-on-primary' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {s === 'ALL' ? 'All stays' : s === 'ADMITTED' ? 'Admitted' : 'Discharged'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <Alert tone="critical" title="Admissions could not load">
          {error}
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          rows={admissions}
          rowKey={(r) => r.id}
          loading={loading}
          busy={busy}
          emptyMessage="No admissions match."
          pagination={{ page, pageSize: PAGE_SIZE, total, onPageChange: setPage }}
        />
      )}

      <AdmitDialog
        open={admitOpen}
        onClose={() => setAdmitOpen(false)}
        onAdmitted={() => refresh()}
      />
    </div>
  );
}
