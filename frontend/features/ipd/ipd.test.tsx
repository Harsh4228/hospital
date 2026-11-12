import { screen } from '@testing-library/react';
import { renderWithApp } from '@/shared/test/render';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdmissionListPage } from './components/admission-list-page';
import * as useIpdModule from './hooks/use-ipd';

vi.mock('./hooks/use-ipd', () => ({
  useAdmissions: vi.fn(),
}));

describe('IPD Frontend Module', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders admission list page with inpatient records', async () => {
    vi.spyOn(useIpdModule, 'useAdmissions').mockReturnValue({
      admissions: [
        {
          id: 'adm-1',
          admissionNumber: 'IPD-000001',
          patientId: 'pat-1',
          patientName: 'Ramesh Patel',
          uhid: 'MRN000101',
          admittingDoctorId: 'doc-1',
          admittingDoctorName: 'Dr. Sharma',
          bedId: 'bed-1',
          bedCode: 'ICU-01',
          wardName: 'ICU Ward',
          roomName: 'Critical Care',
          status: 'ADMITTED',
          reason: 'Severe pneumonia',
          admittedAt: '2026-11-09T08:00:00.000Z',
          dischargedAt: null,
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    });

    renderWithApp(<AdmissionListPage />, { permissions: ['ipd.read', 'ipd.admit'] });

    expect(screen.getByText('Inpatient Stay (IPD)')).toBeDefined();
    expect(screen.getByText('Ramesh Patel')).toBeDefined();
    expect(screen.getByText('IPD-000001')).toBeDefined();
    expect(screen.getByText('ICU-01')).toBeDefined();
    expect(screen.getByText('Admit Patient')).toBeDefined();
  });
});

