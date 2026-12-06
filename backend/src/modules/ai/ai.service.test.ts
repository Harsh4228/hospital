import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

const env = vi.hoisted(() => ({ AI_FEATURES_ENABLED: false, ANTHROPIC_API_KEY: undefined as string | undefined, NODE_ENV: 'test', LOG_LEVEL: 'silent' }));
vi.mock('../../config/env.ts', () => ({ env }));
vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })) },
}));

const PATIENT = { id: 'patient-1', mrn: 'MRN-000123', fullName: 'Asha Rao', firstName: 'Asha', gender: 'FEMALE', phone: '9876543210', dateOfBirth: '1980-03-15' };
vi.mock('../patients/index.ts', () => ({ patientsService: { brief: vi.fn(async () => PATIENT) } }));

const labOrder = (overrides: Record<string, unknown> = {}) => ({
  id: 'order-1',
  orderNumber: 'LAB-1',
  patientId: 'patient-1',
  patientName: 'Asha Rao',
  uhid: 'MRN-000123',
  status: 'VERIFIED',
  verifiedAt: '2026-12-05T06:00:00Z',
  patient: { gender: 'FEMALE', dateOfBirth: '1980-03-15', phone: '9876543210' },
  items: [{ testName: 'Complete blood count', results: [{ parameterName: 'Haemoglobin', value: '9.1', unit: 'g/dL', referenceRange: '12-15', flag: 'LOW' }] }],
  ...overrides,
});
vi.mock('../lab/index.ts', () => ({
  labService: {
    getOrder: vi.fn(async () => labOrder()),
    listOrders: vi.fn(async () => ({ data: [{ id: 'order-1' }], meta: { page: 1, pageSize: 5, total: 1 } })),
  },
}));
vi.mock('../ipd/index.ts', () => ({
  ipdService: {
    getAdmission: vi.fn(async () => ({
      data: { id: 'adm-1', admissionNumber: 'IP-1', patientId: 'patient-1', patientName: 'Asha Rao', uhid: 'MRN-000123', source: 'OPD', departmentName: 'Medicine', reason: 'Fever and breathlessness', admittedAt: '2026-12-02T05:00:00Z' },
    })),
    listNotes: vi.fn(async () => ({
      data: [
        { kind: 'DOCTOR_ROUND', note: 'Chest clear, afebrile. Daughter on 9123456789.', isEnteredInError: false, createdAt: '2026-12-03T05:00:00Z' },
        { kind: 'DOCTOR_ROUND', note: 'Wrong patient note', isEnteredInError: true, createdAt: '2026-12-03T06:00:00Z' },
      ],
    })),
    listMedications: vi.fn(async () => ({ data: [{ medicine: 'Ceftriaxone', dose: '1 g', route: 'IV', frequency: 'BD', isStopped: false }] })),
  },
}));
vi.mock('./ai.repository.ts', () => ({
  aiRepository: {
    createLog: vi.fn(async (data: Record<string, unknown>) => ({ id: 'log-1', ...data })),
    listLogs: vi.fn(async () => ({ rows: [], total: 0 })),
    usageByDay: vi.fn(async () => [
      { day: '2026-12-05', feature: 'CONSULT_NOTE', count: 3n, failed: 1n, inputTokens: 900n, outputTokens: 300n },
      { day: '2026-12-06', feature: 'CONSULT_NOTE', count: 2n, failed: 0n, inputTokens: 600n, outputTokens: 200n },
    ]),
  },
}));

const { aiService, scrubIdentifiers, patientLine } = await import('./ai.service.ts');
const { aiProvider, fakeDriver, anthropicDriver } = await import('./ai.provider.ts');
const { aiRepository } = await import('./ai.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const ctx = makeCtx(['ai.use']);
const consultAnswer = JSON.stringify({ complaints: 'Fever 3 days', examination: 'Temp 101 F', diagnosis: 'Viral fever', advice: 'Fluids' });

function turnOn(respond: () => string = () => consultAnswer) {
  env.AI_FEATURES_ENABLED = true;
  const driver = fakeDriver(respond);
  aiProvider.useDriver(driver);
  return driver;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-06T06:00:00Z'));
  vi.clearAllMocks();
  env.AI_FEATURES_ENABLED = false;
  env.ANTHROPIC_API_KEY = undefined;
  aiProvider.useDriver(anthropicDriver);
});

describe('switch off (the default)', () => {
  it('reports AI helpers as off', () => {
    expect(aiService.status()).toEqual({ enabled: false, reason: 'AI_FEATURES_ENABLED is off', model: null });
  });

  it('refuses every helper with 409 AI_FEATURES_OFF, sends nothing and gathers nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { ipdService } = await import('../ipd/index.ts');
    for (const call of [
      () => aiService.consultNoteDraft(ctx, { text: 'Fever for three days', patientId: null }),
      () => aiService.dischargeSummaryDraft(ctx, 'adm-1'),
      () => aiService.labExplanationDraft(ctx, { labOrderId: 'order-1', language: 'en' }),
    ]) {
      await expect(call()).rejects.toMatchObject({ status: 409, code: 'AI_FEATURES_OFF' });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(ipdService.getAdmission).not.toHaveBeenCalled();
    expect(aiRepository.createLog).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('stays off when the switch is on but no API key is set', async () => {
    env.AI_FEATURES_ENABLED = true;
    expect(aiService.status()).toMatchObject({ enabled: false, reason: 'ANTHROPIC_API_KEY is not set' });
    await expect(aiService.consultNoteDraft(ctx, { text: 'Fever for three days', patientId: null })).rejects.toMatchObject({ code: 'AI_FEATURES_OFF' });
  });
});

describe('switch on', () => {
  it('returns a consultation draft, logs counts without content and audits with the patient', async () => {
    turnOn();
    const result = await aiService.consultNoteDraft(ctx, { text: 'Fever 3 days, temp 101F, likely viral', patientId: 'patient-1' });
    expect(result).toEqual({ draft: JSON.parse(consultAnswer), model: 'fake-model', isDraft: true });
    const log = vi.mocked(aiRepository.createLog).mock.calls[0]![0];
    expect(log).toMatchObject({ feature: 'CONSULT_NOTE', patientId: 'patient-1', userId: ctx.user.id, status: 'SUCCEEDED', model: 'fake-model' });
    expect(log.inputTokens).toBeGreaterThan(0);
    expect(Object.keys(log)).not.toContain('prompt');
    expect(JSON.stringify(log)).not.toContain('Fever');
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ entity: 'ai_request', patientId: 'patient-1' }));
  });

  it('records a failed use when the answer cannot be read', async () => {
    turnOn(() => 'not json');
    await expect(aiService.consultNoteDraft(ctx, { text: 'Fever for three days', patientId: null })).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
    expect(vi.mocked(aiRepository.createLog).mock.calls[0]![0]).toMatchObject({ status: 'FAILED', errorCode: 'AI_PROVIDER_ERROR' });
  });

  it('drafts a discharge summary from the stay, skipping notes entered in error', async () => {
    const driver = turnOn(() => JSON.stringify({ finalDiagnosis: 'Pneumonia', treatmentGiven: 'IV antibiotics', conditionAtDischarge: 'Stable', followUpAdvice: 'Review in 1 week', medicinesAdvice: 'Oral antibiotics' }));
    const result = await aiService.dischargeSummaryDraft(ctx, 'adm-1');
    expect(result.draft.finalDiagnosis).toBe('Pneumonia');
    const prompt = driver.requests[0]!.prompt;
    expect(prompt).toContain('Ceftriaxone');
    expect(prompt).toContain('Haemoglobin 9.1 g/dL (LOW)');
    expect(prompt).not.toContain('Wrong patient note');
    expect(vi.mocked(aiRepository.createLog).mock.calls[0]![0]).toMatchObject({ feature: 'DISCHARGE_SUMMARY', sourceId: 'adm-1', patientId: 'patient-1' });
  });

  it('explains only a verified lab report, in Hindi when asked', async () => {
    const driver = turnOn(() => JSON.stringify({ explanation: 'आपका हीमोग्लोबिन कम है।' }));
    const result = await aiService.labExplanationDraft(ctx, { labOrderId: 'order-1', language: 'hi' });
    expect(result.draft).toEqual({ explanation: 'आपका हीमोग्लोबिन कम है।', language: 'hi' });
    expect(driver.requests[0]!.prompt).toContain('Hindi');

    const { labService } = await import('../lab/index.ts');
    vi.mocked(labService.getOrder).mockResolvedValueOnce(labOrder({ status: 'RESULTS_ENTERED' }) as never);
    await expect(aiService.labExplanationDraft(ctx, { labOrderId: 'order-1', language: 'en' })).rejects.toMatchObject({ code: 'LAB_NOT_VERIFIED' });
  });
});

describe('minimum data', () => {
  const identifiers = ['Asha', 'Rao', '9876543210', '9123456789', 'MRN-000123'];

  it('sends age and sex but no name, phone or MRN for every helper', async () => {
    const driver = turnOn(() => JSON.stringify({ finalDiagnosis: '', treatmentGiven: '', conditionAtDischarge: '', followUpAdvice: '', medicinesAdvice: '', explanation: '', complaints: '', examination: '', diagnosis: '', advice: '' }));
    await aiService.consultNoteDraft(ctx, { text: 'Seen with fever. Call 9876543210. Aadhaar 1234 5678 9012.', patientId: 'patient-1' });
    await aiService.dischargeSummaryDraft(ctx, 'adm-1');
    await aiService.labExplanationDraft(ctx, { labOrderId: 'order-1', language: 'en' });
    expect(driver.requests).toHaveLength(3);
    for (const request of driver.requests) {
      const sent = `${request.system}\n${request.prompt}`;
      for (const value of identifiers) expect(sent).not.toContain(value);
      expect(sent).not.toContain('1234 5678 9012');
      expect(request.prompt).toContain('46 years, female');
    }
  });

  it('scrubs phone and ID-like numbers from free text', () => {
    expect(scrubIdentifiers('Call +91 98765 43210 or 1234-5678-9012, BP 120/80')).toBe('Call [number removed] or [number removed], BP 120/80');
    expect(patientLine(null, '2026-12-06')).toBe('Patient: age and sex not given.');
  });
});

describe('usage', () => {
  it('totals uses per feature over the range', async () => {
    const usage = await aiService.usage(makeCtx(['ai.usage.read']), { from: '2026-12-01', to: '2026-12-06' });
    expect(usage.days).toHaveLength(2);
    expect(usage.totals.find((t) => t.feature === 'CONSULT_NOTE')).toEqual({ feature: 'CONSULT_NOTE', count: 5, failed: 1, inputTokens: 1500, outputTokens: 500 });
    await expect(aiService.usage(ctx, { from: '2026-12-07', to: '2026-12-01' })).rejects.toMatchObject({ code: 'INVALID_RANGE' });
  });
});
