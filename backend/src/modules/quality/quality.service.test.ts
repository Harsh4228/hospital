import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn(), recordMany: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
    nextId: vi.fn(async () => 'INC-2026-000001'),
    getDepartment: vi.fn(async () => ({ id: 'dept-1', name: 'ICU' })),
    departmentNames: vi.fn(async () => new Map([['dept-1', 'ICU']])),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_c: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao' })),
    briefs: vi.fn(async () => new Map()),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function incident(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inc-1',
    hospitalId: 'h',
    branchId: 'b',
    incidentNumber: 'INC-2026-000001',
    type: 'FALL',
    severity: 'MILD',
    occurredAt: NOW,
    location: 'Ward 3',
    patientId: null,
    description: 'Patient slipped in the bathroom',
    isAnonymous: false,
    reportedBy: 'u1',
    status: 'REPORTED',
    rcaNotes: null,
    closedAt: null,
    closedBy: null,
    closureNote: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: 'u1',
    updatedBy: 'u1',
    capas: [],
    ...overrides,
  };
}

const capa = (overrides: Record<string, unknown> = {}) => ({ id: 'capa-1', incidentId: 'inc-1', action: 'Add grab rails', owner: 'Maintenance', dueOn: new Date('2026-12-01T00:00:00Z'), doneAt: null, doneBy: null, version: 1, ...overrides });

const checklist = {
  id: 'cl-1',
  name: 'Hand hygiene audit',
  description: null,
  isActive: true,
  version: 1,
  items: [
    { id: 'it-1', position: 0, text: 'Before patient contact' },
    { id: 'it-2', position: 1, text: 'After patient contact' },
    { id: 'it-3', position: 2, text: 'After body fluid exposure' },
  ],
};

vi.mock('./quality.repository.ts', () => ({
  qualityRepository: {
    createIncident: vi.fn(async (data: Record<string, unknown>) => incident(data)),
    findIncident: vi.fn(async () => incident()),
    updateIncident: vi.fn(async (_id: string, data: Record<string, unknown>) => incident(data)),
    listIncidents: vi.fn(async () => ({ rows: [], total: 0 })),
    createCapa: vi.fn(),
    findCapa: vi.fn(async () => capa()),
    updateCapa: vi.fn(),
    findIndicator: vi.fn(async () => ({ id: 'ind-1', code: 'HH', name: 'Hand hygiene', multiplier: 100, unit: '%', target: 90, direction: 'HIGHER_BETTER', isActive: true, version: 1 })),
    findValue: vi.fn(async () => null),
    createValue: vi.fn(async (data: Record<string, unknown>) => ({ id: 'v-1', version: 1, month: data.month, ...data })),
    updateValue: vi.fn(),
    findChecklist: vi.fn(async () => checklist),
    createAudit: vi.fn(async (data: Record<string, unknown>) => ({ id: 'au-1', createdAt: NOW, ...data, responses: [] })),
    openIncidentsBySeverity: vi.fn(async () => [{ severity: 'SEVERE', _count: { _all: 2 } }]),
    overdueCapas: vi.fn(async () => [{ ...capa(), incident: { id: 'inc-1', incidentNumber: 'INC-1', severity: 'SEVERE', status: 'RCA' } }]),
    activeIndicatorsWithLatest: vi.fn(async () => [
      { id: 'ind-1', code: 'HH', name: 'Hand hygiene', multiplier: 100, unit: '%', target: 90, direction: 'HIGHER_BETTER', isActive: true, version: 1, values: [{ id: 'v', month: new Date('2026-11-01T00:00:00Z'), numerator: 80, denominator: 100, rate: 80, note: null, version: 1 }] },
      { id: 'ind-2', code: 'FALL', name: 'Falls', multiplier: 1000, unit: 'per 1000', target: 2, direction: 'LOWER_BETTER', isActive: true, version: 1, values: [{ id: 'w', month: new Date('2026-11-01T00:00:00Z'), numerator: 1, denominator: 1000, rate: 1, note: null, version: 1 }] },
    ]),
  },
}));

const { qualityService, indicatorRate, targetStatus, compliance, canMove } = await import('./quality.service.ts');
const { qualityRepository: repo } = await import('./quality.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const staff = makeCtx(['quality.incidents.report', 'quality.read', 'quality.manage']);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

describe('rules', () => {
  it('computes the rate and the status against the target', () => {
    expect(indicatorRate(45, 50, 100)).toBe(90);
    expect(indicatorRate(1, 3, 100)).toBe(33.33);
    expect(indicatorRate(0, 0, 100)).toBeNull();
    expect(targetStatus(90, 90, 'HIGHER_BETTER')).toBe('MET');
    expect(targetStatus(3, 2, 'LOWER_BETTER')).toBe('NOT_MET');
    expect(targetStatus(null, 2, 'LOWER_BETTER')).toBe('NO_DATA');
  });

  it('leaves not-applicable items out of compliance', () => {
    expect(compliance(['YES', 'NO', 'NOT_APPLICABLE', 'YES'])).toEqual({ compliant: 2, applicable: 3, pct: 66.67 });
    expect(compliance(['NOT_APPLICABLE']).pct).toBeNull();
  });

  it('only moves incidents forward', () => {
    expect(canMove('REPORTED', 'RCA')).toBe(true);
    expect(canMove('RCA', 'UNDER_REVIEW')).toBe(false);
  });
});

describe('incidents', () => {
  const input = { type: 'FALL' as const, severity: 'MILD' as const, occurredAt: new Date('2026-12-06T04:00:00Z'), location: 'Ward 3', patientId: null, description: 'Patient slipped in the bathroom', anonymous: false };

  it('numbers a report and records the reporter', async () => {
    const r = await qualityService.reportIncident(staff, input);
    expect(r.incidentNumber).toBe('INC-2026-000001');
    expect(repo.createIncident).toHaveBeenCalledWith(expect.objectContaining({ reportedBy: staff.user.id, createdBy: staff.user.id }), expect.anything());
  });

  it('stores no reporter on an anonymous report, not even in the audit log', async () => {
    await qualityService.reportIncident(staff, { ...input, anonymous: true });
    expect(repo.createIncident).toHaveBeenCalledWith(expect.objectContaining({ reportedBy: null, createdBy: null, updatedBy: null, isAnonymous: true }), expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ actor: expect.objectContaining({ id: null, name: null }) }), expect.anything());
  });

  it('audits the patient when one is named', async () => {
    await qualityService.reportIncident(staff, { ...input, patientId: '00000000-0000-7000-8000-000000000099' });
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ patientId: '00000000-0000-7000-8000-000000000099' }), expect.anything());
  });

  it('refuses a future time', async () => {
    await expect(qualityService.reportIncident(staff, { ...input, occurredAt: new Date('2026-12-07T00:00:00Z') })).rejects.toMatchObject({ code: 'INVALID_DATE' });
  });

  it('does not move an incident backwards', async () => {
    vi.mocked(repo.findIncident).mockResolvedValueOnce(incident({ status: 'RCA' }) as never);
    await expect(qualityService.updateIncident(staff, 'inc-1', { version: 1, status: 'UNDER_REVIEW' })).rejects.toMatchObject({ code: 'INVALID_STATUS' });
  });

  it('closes only with RCA notes and every CAPA done', async () => {
    vi.mocked(repo.findIncident).mockResolvedValueOnce(incident({ status: 'RCA' }) as never);
    await expect(qualityService.updateIncident(staff, 'inc-1', { version: 1, status: 'CLOSED' })).rejects.toMatchObject({ code: 'RCA_REQUIRED' });
    vi.mocked(repo.findIncident).mockResolvedValueOnce(incident({ status: 'RCA', rcaNotes: 'Wet floor', capas: [capa()] }) as never);
    await expect(qualityService.updateIncident(staff, 'inc-1', { version: 1, status: 'CLOSED' })).rejects.toMatchObject({ code: 'CAPA_OPEN' });
  });

  it('refuses a stale version', async () => {
    await expect(qualityService.updateIncident(staff, 'inc-1', { version: 9, status: 'UNDER_REVIEW' })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('marks a CAPA done and flags it overdue until then', async () => {
    vi.mocked(repo.findIncident).mockResolvedValue(incident({ capas: [capa()] }) as never);
    const r = await qualityService.setCapaDone(staff, 'inc-1', 'capa-1', 1, true);
    expect(repo.updateCapa).toHaveBeenCalledWith('capa-1', expect.objectContaining({ doneBy: staff.user.id }), 1, expect.anything());
    expect(r.capas[0]!.overdue).toBe(true);
    vi.mocked(repo.findIncident).mockReset();
  });
});

describe('indicators', () => {
  it('computes the rate when a month is entered', async () => {
    const v = await qualityService.recordValue(staff, 'ind-1', { month: '2026-11', numerator: 81, denominator: 90, note: null });
    expect(repo.createValue).toHaveBeenCalledWith(expect.objectContaining({ rate: 90 }), expect.anything());
    expect(v.status).toBe('MET');
  });

  it('refuses a second value for the same month without a version, and a future month', async () => {
    vi.mocked(repo.findValue).mockResolvedValueOnce({ id: 'v-1', version: 1 } as never);
    await expect(qualityService.recordValue(staff, 'ind-1', { month: '2026-11', numerator: 1, denominator: 2, note: null })).rejects.toMatchObject({ code: 'VALUE_EXISTS' });
    await expect(qualityService.recordValue(staff, 'ind-1', { month: '2027-01', numerator: 1, denominator: 2, note: null })).rejects.toMatchObject({ code: 'INVALID_MONTH' });
  });
});

describe('audits', () => {
  const responses = [
    { itemId: 'it-1', result: 'YES' as const, note: null },
    { itemId: 'it-2', result: 'NO' as const, note: null },
    { itemId: 'it-3', result: 'NOT_APPLICABLE' as const, note: null },
  ];

  it('scores compliance and copies the item text', async () => {
    await qualityService.conductAudit(staff, { checklistId: 'cl-1', departmentId: 'dept-1', auditDate: '2026-12-05', responses, note: null });
    expect(repo.createAudit).toHaveBeenCalledWith(
      expect.objectContaining({ compliantCount: 1, applicableCount: 2, compliancePct: 50, checklistName: 'Hand hygiene audit', responses: { create: expect.arrayContaining([expect.objectContaining({ itemText: 'Before patient contact' })]) } }),
      expect.anything(),
    );
  });

  it('needs an answer for every item', async () => {
    await expect(qualityService.conductAudit(staff, { checklistId: 'cl-1', departmentId: 'dept-1', auditDate: '2026-12-05', responses: responses.slice(0, 2), note: null })).rejects.toMatchObject({ code: 'INVALID_RESPONSES' });
  });
});

describe('dashboard', () => {
  it('counts open incidents by severity, lists overdue CAPAs and indicators off target', async () => {
    const d = await qualityService.dashboard(staff);
    expect(d.openIncidentsTotal).toBe(2);
    expect(d.openIncidents.find((s) => s.severity === 'SEVERE')!.count).toBe(2);
    expect(d.overdueCapas).toHaveLength(1);
    expect(d.indicatorsOffTarget.map((i) => i.code)).toEqual(['HH']);
  });
});
