import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionContext, type SessionInfo } from '@/shared/lib/session-context';
import { bedsApi } from './api/beds-api';
import { BedBoardPage } from './components/bed-board-page';
import { BedSetupPage } from './components/bed-setup-page';
import {
  mockBedSummaryCleaning,
  mockBedSummaryFree,
  mockBedSummaryOccupied,
  mockTariffSummary,
  mockWardSummary,
} from './test-fixtures';

const mockSession: SessionInfo = {
  userId: 'user-1',
  userName: 'Nurse Joy',
  roleName: 'Nurse',
  permissions: new Set(['beds.read', 'beds.status.update', 'beds.manage']),
  hospital: {
    name: 'Apollo Hospital',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
  },
};

function Wrapper({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return (
    <SessionContext.Provider value={mockSession}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </SessionContext.Provider>
  );
}

describe('Beds Feature Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('BedBoardPage', () => {
    it('renders live bed board with tiles, status words, and occupant name', async () => {
      vi.spyOn(bedsApi, 'listBeds').mockResolvedValue({
        data: [mockBedSummaryFree, mockBedSummaryOccupied, mockBedSummaryCleaning],
      });
      vi.spyOn(bedsApi, 'listWards').mockResolvedValue({
        data: [mockWardSummary],
      });

      render(
        <Wrapper>
          <BedBoardPage />
        </Wrapper>,
      );

      // Verify Page Title
      expect(await screen.findByText('Live Bed Board')).toBeInTheDocument();

      // Verify Status Pill words
      expect((await screen.findAllByText('Free')).length).toBeGreaterThanOrEqual(1);
      expect((await screen.findAllByText('Occupied')).length).toBeGreaterThanOrEqual(1);
      expect((await screen.findAllByText('Cleaning')).length).toBeGreaterThanOrEqual(1);

      // Verify Bed Codes
      expect(await screen.findByText('B-101')).toBeInTheDocument();
      expect(await screen.findByText('B-102')).toBeInTheDocument();
      expect(await screen.findByText('ICU-01')).toBeInTheDocument();

      // Verify Occupant Name
      expect(await screen.findByText('Ramesh Sharma')).toBeInTheDocument();
      expect(await screen.findByText('UHID-2026-0042')).toBeInTheDocument();

      // Verify action button for cleaning bed
      expect(await screen.findByRole('button', { name: /Mark Ready/i })).toBeInTheDocument();
    });
  });

  describe('BedSetupPage', () => {
    it('renders wards master and bed tariff configuration table', async () => {
      vi.spyOn(bedsApi, 'listWards').mockResolvedValue({
        data: [mockWardSummary],
      });
      vi.spyOn(bedsApi, 'listTariffs').mockResolvedValue({
        data: [mockTariffSummary],
      });

      render(
        <Wrapper>
          <BedSetupPage />
        </Wrapper>,
      );

      expect(await screen.findByText('Ward, Bed & Tariff Configuration')).toBeInTheDocument();
      expect(await screen.findByText('Male Medical Ward')).toBeInTheDocument();
      expect(await screen.findByText('Inpatient Daily Bed Charges')).toBeInTheDocument();
      expect(await screen.findByText('General Ward')).toBeInTheDocument();
      expect(await screen.findByText('₹1,500.00 / day')).toBeInTheDocument();
    });
  });
});

