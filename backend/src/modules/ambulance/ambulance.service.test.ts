import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    nextId: vi.fn(async (_ctx: unknown, key: string) => `${key}-1`),
    pricedServices: vi.fn(async () => new Map([['svc-1', { id: 'svc-1', isActive: true, priceMinor: 150000 }]])),
  },
}));
vi.mock('../staff/index.ts', () => ({ staffService: { names: vi.fn(async () => new Map([['staff-1', 'Raju Driver']])) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao' })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [] })),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function vehicle(overrides: Record<string, unknown> = {}) {
  return {
    id: 'veh-1', hospitalId: 'h', branchId: 'b', registrationNo: 'KA01AB1234', vehicleType: 'ALS', status: 'AVAILABLE',
    fitnessExpiresOn: null, insuranceExpiresOn: null, odometerKm: 1000, note: null, isActive: true, version: 1,
    createdAt: NOW, updatedAt: NOW, createdBy: null, updatedBy: null, ...overrides,
  };
}

function crew(overrides: Record<string, unknown> = {}) {
  return { id: 'crew-1', hospitalId: 'h', branchId: 'b', staffId: null, fullName: 'Raju', phone: '9876543210', role: 'DRIVER', isActive: true, version: 1, ...overrides };
}

function trip(overrides: Record<string, unknown> = {}) {
  return {
    id: 'trip-1', hospitalId: 'h', branchId: 'b', tripNumber: 'AMB-1', tripType: 'EMERGENCY_PICKUP', status: 'REQUESTED',
    callerName: 'Ravi', callerPhone: '9876543210', pickupAddress: 'MG Road', dropToHospital: true, dropAddress: null,
    patientId: 'patient-1', patientName: 'Asha Rao', serviceId: null, chargeMinor: 150000,
    vehicleId: null, driverId: null, attendantId: null, requestedAt: NOW, dispatchedAt: null, pickedAt: null, completedAt: null,
    cancelledAt: null, cancelReason: null, odometerStartKm: null, odometerEndKm: null, lastKnownLocation: null, locationUpdatedAt: null,
    note: null, version: 2, createdAt: NOW, updatedAt: NOW, createdBy: null, updatedBy: null,
    vehicle: null, driver: null, attendant: null, ...overrides,
  };
}

vi.mock('./ambulance.repository.ts', () => ({
  ambulanceRepository: {
    createVehicle: vi.fn(async (data: Record<string, unknown>) => vehicle(data)),
    findVehicle: vi.fn(async () => vehicle()),
    findVehicleByRegistration: vi.fn(async () => null),
    updateVehicle: vi.fn(async (_id: string, data: Record<string, unknown>) => vehicle(data)),
    moveVehicle: vi.fn(async () => 1),
    listVehicles: vi.fn(async () => ({ rows: [], total: 0 })),
    createCrew: vi.fn(async (data: Record<string, unknown>) => crew(data)),
    findCrew: vi.fn(async () => crew()),
    findCrewByStaff: vi.fn(async () => null),
    updateCrew: vi.fn(async (_id: string, data: Record<string, unknown>) => crew(data)),
    listCrew: vi.fn(async () => ({ rows: [], total: 0 })),
    crewBusy: vi.fn(async () => null),
    createTrip: vi.fn(async (data: Record<string, unknown>) => trip(data)),
    findTrip: vi.fn(async () => trip()),
    updateTrip: vi.fn(async (_id: string, data: Record<string, unknown>) => trip(data)),
    listTrips: vi.fn(async () => ({ rows: [], total: 0 })),
    vehicleBoard: vi.fn(async () => [vehicle(), vehicle({ id: 'veh-2', status: 'ON_TRIP' })]),
    repointPatient: vi.fn(),
  },
}));

const { ambulanceService } = await import('./ambulance.service.ts');
const { ambulanceRepository: repo } = await import('./ambulance.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { publish } = await import('../../common/events.ts');
const { settingsService } = await import('../settings/index.ts');

const staff = makeCtx(['ambulance.read', 'ambulance.manage', 'ambulance.fleet.manage']);

const booking = (overrides: Record<string, unknown> = {}) =>
  ({
    tripType: 'EMERGENCY_PICKUP', callerName: 'Ravi', callerPhone: '9876543210', pickupAddress: 'MG Road', dropToHospital: true, dropAddress: null,
    patientId: null, patientName: null, serviceId: null, chargeMinor: null, note: null, ...overrides,
  }) as never;

beforeEach(() => vi.clearAllMocks());

describe('fleet', () => {
  it('adds a vehicle and refuses a duplicate registration', async () => {
    await ambulanceService.createVehicle(staff, { registrationNo: 'KA01AB1234', vehicleType: 'ALS', fitnessExpiresOn: '2027-03-31', insuranceExpiresOn: null, note: null });
    expect(repo.createVehicle).toHaveBeenCalledWith(expect.objectContaining({ fitnessExpiresOn: new Date('2027-03-31T00:00:00Z') }), expect.anything());
    vi.mocked(repo.findVehicleByRegistration).mockResolvedValueOnce(vehicle() as never);
    await expect(ambulanceService.createVehicle(staff, { registrationNo: 'KA01AB1234', vehicleType: 'ALS', fitnessExpiresOn: null, insuranceExpiresOn: null, note: null })).rejects.toMatchObject({ code: 'DUPLICATE_VEHICLE' });
  });

  it('keeps a vehicle on a trip ON_TRIP when edited', async () => {
    vi.mocked(repo.findVehicle).mockResolvedValueOnce(vehicle({ status: 'ON_TRIP' }) as never);
    await ambulanceService.updateVehicle(staff, 'veh-1', { version: 1, registrationNo: 'KA01AB1234', vehicleType: 'ALS', fitnessExpiresOn: null, insuranceExpiresOn: null, note: null, status: 'MAINTENANCE', isActive: true });
    expect(repo.updateVehicle).toHaveBeenCalledWith('veh-1', expect.objectContaining({ status: 'ON_TRIP' }), 1, expect.anything());
  });

  it('takes a crew name from the staff record', async () => {
    await ambulanceService.createCrew(staff, { staffId: 'staff-1', fullName: null, phone: '9876543210', role: 'DRIVER' });
    expect(repo.createCrew).toHaveBeenCalledWith(expect.objectContaining({ staffId: 'staff-1', fullName: 'Raju Driver' }), expect.anything());
  });
});

describe('trips', () => {
  it('books a numbered trip priced from the tariff, audited with the patient', async () => {
    await ambulanceService.createTrip(staff, booking({ patientId: 'patient-1', serviceId: 'svc-1', chargeMinor: 1 }));
    expect(settingsService.nextId).toHaveBeenCalledWith(staff, 'ambulance_trip', expect.anything());
    expect(repo.createTrip).toHaveBeenCalledWith(expect.objectContaining({ tripNumber: 'ambulance_trip-1', chargeMinor: 150000, patientId: 'patient-1', patientName: 'Asha Rao' }), expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('needs a patient for a transfer but not for an emergency pickup', async () => {
    await expect(ambulanceService.createTrip(staff, booking({ tripType: 'INTER_FACILITY' }))).rejects.toMatchObject({ code: 'PATIENT_REQUIRED' });
    await ambulanceService.createTrip(staff, booking({ chargeMinor: 50000 }));
    expect(repo.createTrip).toHaveBeenCalledWith(expect.objectContaining({ patientId: null, chargeMinor: 50000 }), expect.anything());
  });

  it('dispatches: claims the vehicle and records crew and start odometer', async () => {
    await ambulanceService.dispatch(staff, 'trip-1', { version: 2, vehicleId: 'veh-1', driverId: 'crew-1', attendantId: null, odometerStartKm: null });
    expect(repo.moveVehicle).toHaveBeenCalledWith('veh-1', 'AVAILABLE', expect.objectContaining({ status: 'ON_TRIP' }), expect.anything());
    expect(repo.updateTrip).toHaveBeenCalledWith('trip-1', expect.objectContaining({ status: 'DISPATCHED', driverId: 'crew-1', odometerStartKm: 1000 }), 2, expect.anything());
  });

  it('refuses a vehicle someone else just dispatched, a busy one, or a stale version', async () => {
    vi.mocked(repo.moveVehicle).mockResolvedValueOnce(0);
    await expect(ambulanceService.dispatch(staff, 'trip-1', { version: 2, vehicleId: 'veh-1', driverId: 'crew-1', attendantId: null, odometerStartKm: null })).rejects.toMatchObject({ code: 'VEHICLE_NOT_AVAILABLE' });
    vi.mocked(repo.findVehicle).mockResolvedValueOnce(vehicle({ status: 'MAINTENANCE' }) as never);
    await expect(ambulanceService.dispatch(staff, 'trip-1', { version: 2, vehicleId: 'veh-1', driverId: 'crew-1', attendantId: null, odometerStartKm: null })).rejects.toMatchObject({ code: 'VEHICLE_NOT_AVAILABLE' });
    vi.mocked(repo.crewBusy).mockResolvedValueOnce({ tripNumber: 'AMB-9' } as never);
    await expect(ambulanceService.dispatch(staff, 'trip-1', { version: 2, vehicleId: 'veh-1', driverId: 'crew-1', attendantId: null, odometerStartKm: null })).rejects.toMatchObject({ code: 'CREW_ON_TRIP' });
    await expect(ambulanceService.dispatch(staff, 'trip-1', { version: 9, vehicleId: 'veh-1', driverId: 'crew-1', attendantId: null, odometerStartKm: null })).rejects.toMatchObject({ status: 409 });
  });

  it('marks pickup only after dispatch', async () => {
    await expect(ambulanceService.pickup(staff, 'trip-1', 2)).rejects.toMatchObject({ code: 'INVALID_TRIP_STATUS' });
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'DISPATCHED' }) as never);
    await ambulanceService.pickup(staff, 'trip-1', 2);
    expect(repo.updateTrip).toHaveBeenCalledWith('trip-1', expect.objectContaining({ status: 'PATIENT_PICKED' }), 2, expect.anything());
  });

  it('completes: frees the vehicle with the odometer and tells billing the charge', async () => {
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'PATIENT_PICKED', vehicleId: 'veh-1', odometerStartKm: 1000 }) as never);
    await ambulanceService.complete(staff, 'trip-1', 2, 1012);
    expect(repo.moveVehicle).toHaveBeenCalledWith('veh-1', 'ON_TRIP', expect.objectContaining({ status: 'AVAILABLE', odometerKm: 1012 }), expect.anything());
    expect(publish).toHaveBeenCalledWith(staff, expect.objectContaining({ name: 'AmbulanceTripCompleted', patientId: 'patient-1', chargeMinor: 150000 }), expect.anything());
  });

  it('refuses an end odometer below the start, and does not bill a trip without a patient', async () => {
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'DISPATCHED', vehicleId: 'veh-1', odometerStartKm: 1000 }) as never);
    await expect(ambulanceService.complete(staff, 'trip-1', 2, 900)).rejects.toMatchObject({ code: 'INVALID_ODOMETER' });
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'DISPATCHED', vehicleId: 'veh-1', patientId: null }) as never);
    await ambulanceService.complete(staff, 'trip-1', 2, 1010);
    expect(publish).not.toHaveBeenCalled();
  });

  it('cancels with a reason and frees a dispatched vehicle', async () => {
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'DISPATCHED', vehicleId: 'veh-1' }) as never);
    await ambulanceService.cancel(staff, 'trip-1', 2, 'Caller went by taxi');
    expect(repo.updateTrip).toHaveBeenCalledWith('trip-1', expect.objectContaining({ status: 'CANCELLED', cancelReason: 'Caller went by taxi' }), 2, expect.anything());
    expect(repo.moveVehicle).toHaveBeenCalledWith('veh-1', 'ON_TRIP', expect.objectContaining({ status: 'AVAILABLE' }), expect.anything());
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'COMPLETED' }) as never);
    await expect(ambulanceService.cancel(staff, 'trip-1', 2, 'Late')).rejects.toMatchObject({ code: 'INVALID_TRIP_STATUS' });
  });

  it('updates the last known location of a trip on the road', async () => {
    vi.mocked(repo.findTrip).mockResolvedValueOnce(trip({ status: 'DISPATCHED' }) as never);
    await ambulanceService.updateLocation(staff, 'trip-1', 2, 'Near Silk Board');
    expect(repo.updateTrip).toHaveBeenCalledWith('trip-1', expect.objectContaining({ lastKnownLocation: 'Near Silk Board' }), 2, expect.anything());
  });

  it('counts vehicles on the board and audits a read of a patient trip', async () => {
    const board = await ambulanceService.board(staff);
    expect(board.counts).toEqual({ available: 1, onTrip: 1, maintenance: 0 });
    await ambulanceService.getTrip(staff, 'trip-1');
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});
