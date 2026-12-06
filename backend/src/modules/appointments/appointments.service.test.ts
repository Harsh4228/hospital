import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })) } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../notifications/index.ts', () => ({ outboundService: { queue: vi.fn(async () => ({ id: 'msg-1' })) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-2026-000001', fullName: 'Asha Rao', firstName: 'Asha', phone: '+919876543210', deceasedAt: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-2026-000001', fullName: 'Asha Rao', firstName: 'Asha', lastName: 'Rao' }]])),
  },
}));
vi.mock('../staff/index.ts', () => ({ staffService: { doctorsOn: vi.fn(), names: vi.fn(async () => new Map([['doc-1', 'Dr Meera Iyer']])) } }));
vi.mock('./appointments.repository.ts', () => ({
  appointmentsRepository: {
    lockDoctorDay: vi.fn(),
    takenStarts: vi.fn(async () => new Set<number>()),
    findOpenFor: vi.fn(async () => null),
    nextToken: vi.fn(async () => 7),
    create: vi.fn(async (data: Record<string, unknown>) => ({ id: 'appt-1', version: 1, createdAt: new Date(), ...data })),
    find: vi.fn(),
    update: vi.fn(async (id: string, data: Record<string, unknown>) => ({ ...appointment(), id, ...data })),
    countsByDoctor: vi.fn(async () => []),
    firstWithStatus: vi.fn(async () => null),
    queueFor: vi.fn(async () => []),
  },
}));

const { appointmentsService, displayName, slotTimes, TRANSITIONS } = await import('./appointments.service.ts');
const { outboundService } = await import('../notifications/index.ts');
const { appointmentsRepository: repo } = await import('./appointments.repository.ts');
const { staffService } = await import('../staff/index.ts');
const { auditService } = await import('../../audit/index.ts');

const desk = makeCtx(['appointments.read', 'appointments.book']);
const doctorCtx = makeCtx(['appointments.read', 'appointments.consult']);

// 30 Oct 2026 08:00 in India (02:30 UTC): the morning session has not started.
const NOW = new Date('2026-10-30T02:30:00Z');
const TODAY = '2026-10-30';

const morning = { startMinute: 9 * 60, endMinute: 10 * 60, slotMinutes: 15, room: 'OPD 2' };
function doctor(overrides: Record<string, unknown> = {}) {
  return { id: 'doc-1', fullName: 'Dr Meera Iyer', specialty: 'General medicine', department: null, onLeave: false, sessions: [morning], ...overrides };
}

function appointment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'appt-1',
    hospitalId: 'h',
    branchId: 'b',
    patientId: 'patient-1',
    doctorId: 'doc-1',
    date: new Date(`${TODAY}T00:00:00Z`),
    startAt: new Date('2026-10-30T03:30:00Z'),
    slotMinutes: 15,
    room: 'OPD 2',
    kind: 'SCHEDULED',
    visitType: 'NEW',
    tokenNumber: 3,
    status: 'BOOKED',
    channel: 'FRONT_DESK',
    mode: 'IN_PERSON',
    videoLink: null,
    remindedAt: null,
    reason: null,
    note: null,
    cancelReason: null,
    checkedInAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    version: 2,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

const booking = (overrides: Record<string, unknown> = {}) =>
  ({ patientId: 'patient-1', doctorId: 'doc-1', date: TODAY, time: '09:30', kind: 'SCHEDULED', visitType: 'NEW', channel: 'FRONT_DESK', mode: 'IN_PERSON', videoLink: null, notifyPatient: true, reason: 'Fever for 3 days', note: null, ...overrides }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.mocked(staffService.doctorsOn).mockResolvedValue([doctor()] as never);
});
afterEach(() => vi.useRealTimers());

describe('slotTimes', () => {
  it('cuts each session into whole slots', () => {
    expect(slotTimes([morning]).map((s) => s.time)).toEqual(['09:00', '09:15', '09:30', '09:45']);
    // A 50-minute session at 20 minutes has two whole slots; the last 10 minutes are not a slot.
    expect(slotTimes([{ startMinute: 14 * 60, endMinute: 14 * 60 + 50, slotMinutes: 20, room: null }]).map((s) => s.time)).toEqual(['14:00', '14:20']);
  });

  it('puts several sessions in time order', () => {
    const evening = { startMinute: 17 * 60, endMinute: 17 * 60 + 30, slotMinutes: 30, room: null };
    expect(slotTimes([evening, morning]).map((s) => s.time)).toEqual(['09:00', '09:15', '09:30', '09:45', '17:00']);
  });
});

describe('slots', () => {
  it('marks taken and past slots unavailable', async () => {
    vi.setSystemTime(new Date('2026-10-30T03:35:00Z')); // 09:05 in India
    vi.mocked(repo.takenStarts).mockResolvedValueOnce(new Set([new Date('2026-10-30T04:00:00Z').getTime()])); // 09:30
    const day = await appointmentsService.slots(desk, 'doc-1', TODAY);
    expect(day.slots.map((s) => [s.time, s.available, s.taken])).toEqual([
      ['09:00', false, false],
      ['09:15', true, false],
      ['09:30', false, true],
      ['09:45', true, false],
    ]);
  });
});

describe('booking', () => {
  it('books a free slot with the next token, under a lock on the doctor\'s day', async () => {
    const result = await appointmentsService.book(desk, booking());
    expect(repo.lockDoctorDay).toHaveBeenCalledWith('doc-1', TODAY, expect.anything());
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'BOOKED', tokenNumber: 7, startAt: new Date('2026-10-30T04:00:00Z'), slotMinutes: 15, room: 'OPD 2' }),
      expect.anything(),
    );
    expect(result).toMatchObject({ time: '09:30', tokenNumber: 7, doctor: { name: 'Dr Meera Iyer' } });
    expect(auditService.record).toHaveBeenCalledWith(desk, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('refuses a taken slot, a time that is not a slot, a past time and a doctor on leave', async () => {
    vi.mocked(repo.takenStarts).mockResolvedValueOnce(new Set([new Date('2026-10-30T04:00:00Z').getTime()]));
    await expect(appointmentsService.book(desk, booking())).rejects.toMatchObject({ code: 'SLOT_TAKEN' });
    await expect(appointmentsService.book(desk, booking({ time: '09:10' }))).rejects.toMatchObject({ code: 'NOT_A_SLOT' });
    vi.setSystemTime(new Date('2026-10-30T04:05:00Z')); // 09:35
    await expect(appointmentsService.book(desk, booking({ time: '09:30' }))).rejects.toMatchObject({ code: 'SLOT_IN_PAST' });
    vi.mocked(staffService.doctorsOn).mockResolvedValue([doctor({ onLeave: true })] as never);
    await expect(appointmentsService.book(desk, booking({ time: '09:45' }))).rejects.toMatchObject({ code: 'DOCTOR_ON_LEAVE' });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('allows one open appointment per patient, doctor and day', async () => {
    vi.mocked(repo.findOpenFor).mockResolvedValueOnce(appointment({ tokenNumber: 2 }) as never);
    await expect(appointmentsService.book(desk, booking())).rejects.toMatchObject({ code: 'ALREADY_BOOKED' });
  });

  it('adds a walk-in to today\'s queue, already checked in, with no slot', async () => {
    await appointmentsService.book(desk, booking({ kind: 'WALK_IN', time: null }));
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'WALK_IN', status: 'CHECKED_IN', startAt: null, slotMinutes: null, tokenNumber: 7, checkedInAt: NOW }), expect.anything());
    await expect(appointmentsService.book(desk, booking({ kind: 'WALK_IN', time: null, date: '2026-10-31' }))).rejects.toMatchObject({ code: 'WALK_IN_TODAY_ONLY' });
  });
});

describe('the queue', () => {
  it('only allows the next steps, each by the right person', () => {
    expect(Object.keys(TRANSITIONS.BOOKED)).toEqual(['CHECKED_IN', 'NO_SHOW', 'CANCELLED']);
    expect(TRANSITIONS.CHECKED_IN.IN_CONSULTATION).toBe('appointments.consult');
    expect(TRANSITIONS.COMPLETED).toEqual({});
  });

  it('checks a patient in, then the doctor calls them in and completes', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await appointmentsService.changeStatus(desk, 'appt-1', { status: 'CHECKED_IN', reason: null, version: 2 });
    expect(repo.update).toHaveBeenCalledWith('appt-1', expect.objectContaining({ status: 'CHECKED_IN', checkedInAt: NOW }), expect.anything(), 2);

    vi.mocked(repo.find).mockResolvedValueOnce(appointment({ status: 'CHECKED_IN' }) as never);
    await expect(appointmentsService.changeStatus(desk, 'appt-1', { status: 'IN_CONSULTATION', reason: null, version: 2 })).rejects.toMatchObject({ status: 403 });

    vi.mocked(repo.find).mockResolvedValueOnce(appointment({ status: 'CHECKED_IN' }) as never);
    await appointmentsService.changeStatus(doctorCtx, 'appt-1', { status: 'IN_CONSULTATION', reason: null, version: 2 });
    expect(repo.update).toHaveBeenLastCalledWith('appt-1', expect.objectContaining({ status: 'IN_CONSULTATION', startedAt: NOW }), expect.anything(), 2);
  });

  it('refuses steps out of order and stale changes', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment({ status: 'COMPLETED' }) as never);
    await expect(appointmentsService.changeStatus(desk, 'appt-1', { status: 'CANCELLED', reason: 'x', version: 2 })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await expect(appointmentsService.changeStatus(desk, 'appt-1', { status: 'CHECKED_IN', reason: null, version: 1 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('marks a no-show only after the appointment time', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await expect(appointmentsService.changeStatus(desk, 'appt-1', { status: 'NO_SHOW', reason: null, version: 2 })).rejects.toMatchObject({ code: 'TOO_EARLY_FOR_NO_SHOW' });
    vi.setSystemTime(new Date('2026-10-30T05:00:00Z'));
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await appointmentsService.changeStatus(desk, 'appt-1', { status: 'NO_SHOW', reason: null, version: 2 });
    expect(repo.update).toHaveBeenCalledWith('appt-1', expect.objectContaining({ status: 'NO_SHOW' }), expect.anything(), 2);
  });

  it('keeps the reason when cancelling', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await appointmentsService.changeStatus(desk, 'appt-1', { status: 'CANCELLED', reason: 'Patient called to cancel', version: 2 });
    expect(repo.update).toHaveBeenCalledWith('appt-1', expect.objectContaining({ status: 'CANCELLED', cancelReason: 'Patient called to cancel', cancelledAt: NOW }), expect.anything(), 2);
  });
});

describe('rescheduling', () => {
  it('moves a booked visit within the day, keeping its token', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await appointmentsService.reschedule(desk, 'appt-1', { date: TODAY, time: '09:45', version: 2, notifyPatient: false });
    expect(repo.takenStarts).toHaveBeenCalledWith('doc-1', TODAY, 'appt-1', expect.anything());
    expect(repo.update).toHaveBeenCalledWith('appt-1', expect.objectContaining({ startAt: new Date('2026-10-30T04:15:00Z'), tokenNumber: 3 }), expect.anything(), 2);
  });

  it('gives a new token on another day, and refuses once the patient has arrived', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment() as never);
    await appointmentsService.reschedule(desk, 'appt-1', { date: '2026-11-02', time: '09:00', version: 2, notifyPatient: false });
    expect(repo.update).toHaveBeenCalledWith('appt-1', expect.objectContaining({ date: new Date('2026-11-02T00:00:00Z'), tokenNumber: 7 }), expect.anything(), 2);

    vi.mocked(repo.find).mockResolvedValueOnce(appointment({ status: 'CHECKED_IN' }) as never);
    await expect(appointmentsService.reschedule(desk, 'appt-1', { date: TODAY, time: '09:45', version: 2, notifyPatient: false })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
  });
});

describe('messages to the patient', () => {
  it('queues a booking SMS for a scheduled visit, and none when the desk says not to', async () => {
    await appointmentsService.book(desk, booking());
    expect(outboundService.queue).toHaveBeenCalledWith(
      desk,
      expect.objectContaining({ channel: 'SMS', template: 'APPOINTMENT_BOOKED', patientId: 'patient-1', entityType: 'appointment' }),
      expect.anything(),
    );
    vi.mocked(outboundService.queue).mockClear();
    await appointmentsService.book(desk, booking({ notifyPatient: false }));
    expect(outboundService.queue).not.toHaveBeenCalled();
  });

  it('refuses a reminder for a visit that is no longer booked', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(appointment({ status: 'COMPLETED' }) as never);
    await expect(appointmentsService.remind(desk, 'appt-1')).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
  });
});

describe('call next', () => {
  it('calls the lowest waiting token in when the doctor is free', async () => {
    vi.mocked(repo.firstWithStatus).mockResolvedValueOnce(null).mockResolvedValueOnce(appointment({ id: 'appt-2', status: 'CHECKED_IN', tokenNumber: 4 }) as never);
    await appointmentsService.callNext(doctorCtx, 'doc-1');
    expect(repo.lockDoctorDay).toHaveBeenCalledWith('doc-1', TODAY, expect.anything());
    expect(repo.update).toHaveBeenCalledWith('appt-2', expect.objectContaining({ status: 'IN_CONSULTATION', startedAt: NOW }), expect.anything(), 2);
  });

  it('refuses while a patient is still inside, or when nobody is waiting', async () => {
    vi.mocked(repo.firstWithStatus).mockResolvedValueOnce(appointment({ status: 'IN_CONSULTATION' }) as never);
    await expect(appointmentsService.callNext(doctorCtx, 'doc-1')).rejects.toMatchObject({ code: 'DOCTOR_BUSY' });
    vi.mocked(repo.firstWithStatus).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(appointmentsService.callNext(doctorCtx, 'doc-1')).rejects.toMatchObject({ code: 'QUEUE_EMPTY' });
  });
});

describe('waiting-room board', () => {
  it('shows first name and last initial only, and is not audited', async () => {
    vi.mocked(repo.queueFor).mockResolvedValueOnce([
      appointment({ status: 'IN_CONSULTATION', tokenNumber: 2, startedAt: NOW }),
      appointment({ id: 'appt-3', status: 'CHECKED_IN', tokenNumber: 5 }),
    ] as never);
    const board = await appointmentsService.queueBoard(desk, {});
    expect(board.doctors[0]).toMatchObject({ now: { tokenNumber: 2, name: 'Asha R.' }, next: [{ tokenNumber: 5, name: 'Asha R.' }], waiting: 1 });
    expect(JSON.stringify(board)).not.toContain('Rao');
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('falls back to a neutral word when there is no name', () => {
    expect(displayName(null, null)).toBe('Patient');
    expect(displayName('Ramesh', 'kumar')).toBe('Ramesh K.');
  });
});
