import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })), nextId: vi.fn(async (_ctx: unknown, key: string) => `${key}-1`) },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['tech-1', 'Meena Tech']])) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao', deceasedAt: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [] })),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');
const DAY = 86_400_000;

function donor(overrides: Record<string, unknown> = {}) {
  return {
    id: 'donor-1',
    hospitalId: 'h',
    branchId: 'b',
    donorNumber: 'BD-1',
    fullName: 'Ravi Kumar',
    phone: '9876543210',
    gender: 'MALE',
    bloodGroup: 'O_NEG',
    dateOfBirth: new Date('1990-01-01T00:00:00Z'),
    lastDonationAt: null,
    deferredUntil: null,
    deferralReason: null,
    isActive: true,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

function unit(overrides: Record<string, unknown> = {}) {
  return {
    id: 'unit-1',
    hospitalId: 'h',
    branchId: 'b',
    donationId: 'don-1',
    bagNumber: 'BAG-1',
    component: 'PRBC',
    bloodGroup: 'O_NEG',
    volumeMl: 280,
    collectedAt: NOW,
    expiresAt: new Date(NOW.getTime() + 30 * DAY),
    status: 'AVAILABLE',
    issuedAt: null,
    issuedBy: null,
    issuedToPatientId: null,
    requestId: null,
    discardedAt: null,
    discardReason: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: 'req-1',
    hospitalId: 'h',
    branchId: 'b',
    requestNumber: 'BR-1',
    patientId: 'patient-1',
    bloodGroup: 'A_POS',
    component: 'PRBC',
    unitsRequested: 2,
    unitsIssued: 0,
    urgency: 'URGENT',
    status: 'OPEN',
    indication: null,
    requiredBy: null,
    cancelledAt: null,
    cancelReason: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    crossmatches: [],
    units: [],
    reactions: [],
    ...overrides,
  };
}

vi.mock('./bloodbank.repository.ts', () => ({
  bloodbankRepository: {
    lockDonor: vi.fn(),
    createDonor: vi.fn(async (data: Record<string, unknown>) => donor(data)),
    findDonor: vi.fn(async () => donor()),
    findDonorByPhone: vi.fn(async () => null),
    updateDonor: vi.fn(async (_id: string, data: Record<string, unknown>) => donor(data)),
    listDonors: vi.fn(async () => ({ rows: [], total: 0 })),
    createDonation: vi.fn(async () => ({ id: 'don-1' })),
    findDonation: vi.fn(async () => ({
      id: 'don-1',
      donorId: 'donor-1',
      kind: 'WHOLE_BLOOD',
      donatedAt: NOW,
      volumeMl: 450,
      hemoglobinGdl: null,
      weightKg: null,
      screeningStatus: 'PENDING',
      screenedAt: null,
      screeningNote: null,
      note: null,
      version: 1,
      units: [unit({ status: 'QUARANTINE' })],
      donor: donor(),
    })),
    updateDonation: vi.fn(),
    releaseDonationUnits: vi.fn(),
    findUnit: vi.fn(async () => unit()),
    updateUnit: vi.fn(async (_id: string, data: Record<string, unknown>) => unit(data)),
    claimUnit: vi.fn(async () => 1),
    listUnits: vi.fn(async () => ({ rows: [], total: 0 })),
    stockCounts: vi.fn(async () => []),
    countOpenRequests: vi.fn(async () => 0),
    createRequest: vi.fn(async (data: Record<string, unknown>) => request(data)),
    findRequest: vi.fn(async () => request()),
    updateRequest: vi.fn(async (_id: string, data: Record<string, unknown>) => request(data)),
    listRequests: vi.fn(async () => ({ rows: [], total: 0 })),
    createCrossmatch: vi.fn(),
    latestCrossmatch: vi.fn(async () => ({ result: 'COMPATIBLE' })),
    createReaction: vi.fn(),
  },
}));

const { bloodbankService, compatibleDonorGroups, donorEligibility, ageOn } = await import('./bloodbank.service.ts');
const { bloodbankRepository: repo } = await import('./bloodbank.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { publish } = await import('../../common/events.ts');
const { settingsService } = await import('../settings/index.ts');

const staff = makeCtx(['bloodbank.read', 'bloodbank.donors.manage', 'bloodbank.stock.manage', 'bloodbank.crossmatch', 'bloodbank.issue']);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('rules', () => {
  it('counts full years of age', () => {
    expect(ageOn('2008-12-07', '2026-12-06')).toBe(17);
    expect(ageOn('2008-12-06', '2026-12-06')).toBe(18);
  });

  it('matches red cells by antigen and plasma by antibody', () => {
    expect(compatibleDonorGroups('AB_POS', 'PRBC')).toHaveLength(8);
    expect(compatibleDonorGroups('O_NEG', 'PRBC')).toEqual(['O_NEG']);
    expect(compatibleDonorGroups('A_NEG', 'PRBC')).toEqual(['A_NEG', 'O_NEG']);
    expect(compatibleDonorGroups('O_POS', 'FFP')).toHaveLength(8);
    expect(compatibleDonorGroups('AB_NEG', 'FFP')).toEqual(['AB_POS', 'AB_NEG']);
    expect(compatibleDonorGroups('B_POS', 'WHOLE_BLOOD')).toEqual(['B_POS', 'B_NEG']);
  });

  it('defers a donor within 90 days of a whole-blood donation, or outside 18 to 65', () => {
    expect(donorEligibility(donor({ lastDonationAt: new Date('2026-10-01T00:00:00Z') }) as never, '2026-12-06')).toMatchObject({ eligible: false, nextEligibleOn: '2026-12-30' });
    expect(donorEligibility(donor({ lastDonationAt: new Date('2026-09-01T00:00:00Z') }) as never, '2026-12-06').eligible).toBe(true);
    expect(donorEligibility(donor({ dateOfBirth: new Date('1960-01-01T00:00:00Z') }) as never, '2026-12-06').eligible).toBe(false);
    expect(donorEligibility(donor({ deferredUntil: new Date('2026-12-10T00:00:00Z'), deferralReason: 'Low Hb' }) as never, '2026-12-06').reason).toContain('Low Hb');
  });
});

describe('donors', () => {
  it('registers a numbered donor and refuses someone under 18', async () => {
    const d = await bloodbankService.registerDonor(staff, { fullName: 'Ravi Kumar', phone: '9876543210', gender: 'MALE', bloodGroup: 'O_NEG', dateOfBirth: '1990-01-01', lastDonationAt: null });
    expect(settingsService.nextId).toHaveBeenCalledWith(staff, 'blood_donor', expect.anything());
    expect(d.eligibility.eligible).toBe(true);
    await expect(
      bloodbankService.registerDonor(staff, { fullName: 'Young', phone: '9876543211', gender: null, bloodGroup: 'O_NEG', dateOfBirth: '2010-01-01', lastDonationAt: null }),
    ).rejects.toMatchObject({ code: 'DONOR_AGE' });
  });

  it('refuses a second donor with the same phone', async () => {
    vi.mocked(repo.findDonorByPhone).mockResolvedValueOnce(donor() as never);
    await expect(
      bloodbankService.registerDonor(staff, { fullName: 'Ravi', phone: '9876543210', gender: null, bloodGroup: 'O_NEG', dateOfBirth: '1990-01-01', lastDonationAt: null }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_DONOR' });
  });
});

describe('donations', () => {
  const input = (overrides: Record<string, unknown> = {}) =>
    ({ donorId: 'donor-1', kind: 'WHOLE_BLOOD', volumeMl: 450, hemoglobinGdl: 14, weightKg: 70, components: [{ component: 'PRBC', volumeMl: 280 }, { component: 'FFP', volumeMl: 200 }], note: null, ...overrides }) as never;

  it('makes one quarantined bag per component with its shelf life, and stamps the donor', async () => {
    await bloodbankService.recordDonation(staff, input());
    const data = vi.mocked(repo.createDonation).mock.calls[0]![0] as { units: { create: Record<string, unknown>[] } };
    expect(data.units.create).toEqual([
      expect.objectContaining({ bagNumber: 'blood_bag-1', component: 'PRBC', bloodGroup: 'O_NEG', expiresAt: new Date(NOW.getTime() + 42 * DAY) }),
      expect.objectContaining({ component: 'FFP', expiresAt: new Date(NOW.getTime() + 365 * DAY) }),
    ]);
    expect(repo.lockDonor).toHaveBeenCalledWith('donor-1', expect.anything());
    expect(repo.updateDonor).toHaveBeenCalledWith('donor-1', expect.objectContaining({ lastDonationAt: new Date('2026-12-06T00:00:00Z') }), undefined, expect.anything());
  });

  it('refuses a donor who gave blood recently, or with low haemoglobin', async () => {
    vi.mocked(repo.findDonor).mockResolvedValueOnce(donor({ lastDonationAt: new Date('2026-11-01T00:00:00Z') }) as never);
    await expect(bloodbankService.recordDonation(staff, input())).rejects.toMatchObject({ code: 'DONOR_DEFERRED' });
    await expect(bloodbankService.recordDonation(staff, input({ hemoglobinGdl: 11 }))).rejects.toMatchObject({ code: 'DONOR_DEFERRED' });
    expect(repo.createDonation).not.toHaveBeenCalled();
  });

  it('releases bags on a non-reactive screen and discards them on a reactive one', async () => {
    await bloodbankService.screenDonation(staff, 'don-1', { version: 1, status: 'NON_REACTIVE', note: null });
    expect(repo.releaseDonationUnits).toHaveBeenCalledWith('don-1', expect.objectContaining({ status: 'AVAILABLE' }), expect.anything());
    await bloodbankService.screenDonation(staff, 'don-1', { version: 1, status: 'REACTIVE', note: null });
    expect(repo.releaseDonationUnits).toHaveBeenLastCalledWith('don-1', expect.objectContaining({ status: 'DISCARDED', discardReason: 'Reactive on screening' }), expect.anything());
    expect(repo.updateDonor).toHaveBeenCalledWith('donor-1', expect.objectContaining({ isActive: false }), undefined, expect.anything());
  });
});

describe('stock', () => {
  it('counts available, near-expiry, expired and quarantined units by group and component', async () => {
    vi.mocked(repo.stockCounts).mockResolvedValueOnce([
      { bloodGroup: 'O_NEG', component: 'PRBC', status: 'AVAILABLE', expiresAt: new Date(NOW.getTime() + 30 * DAY) },
      { bloodGroup: 'O_NEG', component: 'PRBC', status: 'AVAILABLE', expiresAt: new Date(NOW.getTime() + 2 * DAY) },
      { bloodGroup: 'O_NEG', component: 'PRBC', status: 'AVAILABLE', expiresAt: new Date(NOW.getTime() - DAY) },
      { bloodGroup: 'O_NEG', component: 'PRBC', status: 'QUARANTINE', expiresAt: new Date(NOW.getTime() + 40 * DAY) },
    ] as never);
    const stock = await bloodbankService.stock(staff);
    expect(stock.cells.find((c) => c.bloodGroup === 'O_NEG' && c.component === 'PRBC')).toEqual({ bloodGroup: 'O_NEG', component: 'PRBC', available: 2, nearExpiry: 1, expired: 1, quarantine: 1 });
  });

  it('discards a unit with its reason but never an issued one', async () => {
    await bloodbankService.discardUnit(staff, 'unit-1', 1, 'Expired');
    expect(repo.updateUnit).toHaveBeenCalledWith('unit-1', expect.objectContaining({ status: 'DISCARDED', discardReason: 'Expired' }), 1, expect.anything());
    vi.mocked(repo.findUnit).mockResolvedValueOnce(unit({ status: 'ISSUED' }) as never);
    await expect(bloodbankService.discardUnit(staff, 'unit-1', 1, 'Expired')).rejects.toMatchObject({ code: 'UNIT_ISSUED' });
  });
});

describe('requests, cross-match and issue', () => {
  it('creates a numbered request, audited with the patient', async () => {
    await bloodbankService.createRequest(staff, { patientId: 'patient-1', bloodGroup: 'A_POS', component: 'PRBC', units: 2, urgency: 'URGENT', indication: null, requiredBy: null });
    expect(repo.createRequest).toHaveBeenCalledWith(expect.objectContaining({ requestNumber: 'blood_request-1', unitsRequested: 2 }), expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('records who cross-matched, and refuses a bag of an unsuitable group', async () => {
    await bloodbankService.crossmatch(staff, 'req-1', { unitId: 'unit-1', result: 'COMPATIBLE', note: null });
    expect(repo.createCrossmatch).toHaveBeenCalledWith(expect.objectContaining({ testedBy: staff.user.id, result: 'COMPATIBLE', patientId: 'patient-1' }), expect.anything());
    vi.mocked(repo.findUnit).mockResolvedValueOnce(unit({ bloodGroup: 'B_POS' }) as never);
    await expect(bloodbankService.crossmatch(staff, 'req-1', { unitId: 'unit-1', result: 'COMPATIBLE', note: null })).rejects.toMatchObject({ code: 'GROUP_INCOMPATIBLE' });
  });

  it('issues a compatible bag, counts it and tells billing', async () => {
    await bloodbankService.issue(staff, 'req-1', 1, 'unit-1');
    expect(repo.claimUnit).toHaveBeenCalledWith('unit-1', expect.objectContaining({ issuedToPatientId: 'patient-1', requestId: 'req-1' }), expect.anything());
    expect(repo.updateRequest).toHaveBeenCalledWith('req-1', expect.objectContaining({ unitsIssued: 1, status: 'OPEN' }), 1, expect.anything());
    expect(publish).toHaveBeenCalledWith(staff, expect.objectContaining({ name: 'BloodbankUnitIssued', bagNumber: 'BAG-1', patientId: 'patient-1' }), expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ patientId: 'patient-1', entity: 'blood_unit' }), expect.anything());
  });

  it('fulfils the request with its last unit', async () => {
    vi.mocked(repo.findRequest).mockResolvedValueOnce(request({ unitsIssued: 1 }) as never);
    await bloodbankService.issue(staff, 'req-1', 1, 'unit-1');
    expect(repo.updateRequest).toHaveBeenCalledWith('req-1', expect.objectContaining({ unitsIssued: 2, status: 'FULFILLED' }), 1, expect.anything());
  });

  it('refuses to issue without a compatible cross-match, or a bag someone else took', async () => {
    vi.mocked(repo.latestCrossmatch).mockResolvedValueOnce(null);
    await expect(bloodbankService.issue(staff, 'req-1', 1, 'unit-1')).rejects.toMatchObject({ code: 'NOT_CROSSMATCHED' });
    vi.mocked(repo.latestCrossmatch).mockResolvedValueOnce({ result: 'INCOMPATIBLE' } as never);
    await expect(bloodbankService.issue(staff, 'req-1', 1, 'unit-1')).rejects.toMatchObject({ code: 'CROSSMATCH_INCOMPATIBLE' });
    vi.mocked(repo.claimUnit).mockResolvedValueOnce(0);
    await expect(bloodbankService.issue(staff, 'req-1', 1, 'unit-1')).rejects.toMatchObject({ code: 'UNIT_NOT_AVAILABLE' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('refuses a stale request version and an expired bag', async () => {
    await expect(bloodbankService.issue(staff, 'req-1', 9, 'unit-1')).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.findUnit).mockResolvedValueOnce(unit({ expiresAt: new Date(NOW.getTime() - 1) }) as never);
    await expect(bloodbankService.issue(staff, 'req-1', 1, 'unit-1')).rejects.toMatchObject({ code: 'UNIT_EXPIRED' });
  });

  it('records a reaction only to a bag issued on the request', async () => {
    const reaction = { unitId: 'unit-1', reaction: 'Fever and chills', severity: 'MILD' as const, occurredAt: NOW, note: null };
    await expect(bloodbankService.recordReaction(staff, 'req-1', reaction)).rejects.toMatchObject({ code: 'UNIT_NOT_ISSUED' });
    vi.mocked(repo.findRequest).mockResolvedValueOnce(request({ units: [unit({ status: 'ISSUED', issuedBy: 'tech-1' })] }) as never);
    await bloodbankService.recordReaction(staff, 'req-1', reaction);
    expect(repo.createReaction).toHaveBeenCalledWith(expect.objectContaining({ patientId: 'patient-1', severity: 'MILD' }), expect.anything());
  });

  it('audits viewing a request as a read of the patient record', async () => {
    await bloodbankService.getRequest(staff, 'req-1');
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});
