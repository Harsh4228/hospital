import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { assertVersion, staleRecord } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { BloodbankDonation, BloodbankDonor, BloodbankUnit } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { bloodbankRepository as repo, type RequestWithDetail } from './bloodbank.repository.ts';
import {
  BLOOD_GROUPS,
  COMPONENTS,
  DONATION_INTERVAL_DAYS,
  DONOR_MAX_AGE,
  DONOR_MIN_AGE,
  MIN_HEMOGLOBIN_GDL,
  MIN_WEIGHT_KG,
  NEAR_EXPIRY_DAYS,
  SHELF_LIFE_DAYS,
  type BloodGroup,
  type Component,
  type CreateDonationInput,
  type CreateDonorInput,
  type CreateRequestInput,
  type CrossmatchInput,
  type ListDonationsQuery,
  type ListDonorsQuery,
  type ListRequestsQuery,
  type ListUnitsQuery,
  type ReactionInput,
  type ScreenDonationInput,
  type UpdateDonorInput,
} from './bloodbank.schemas.ts';

const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

export const GROUP_WORDS: Record<BloodGroup, string> = { A_POS: 'A+', A_NEG: 'A−', B_POS: 'B+', B_NEG: 'B−', AB_POS: 'AB+', AB_NEG: 'AB−', O_POS: 'O+', O_NEG: 'O−' };
export const COMPONENT_WORDS: Record<Component, string> = { WHOLE_BLOOD: 'Whole blood', PRBC: 'Packed red cells', FFP: 'Fresh frozen plasma', PLATELETS: 'Platelets', CRYO: 'Cryoprecipitate' };

// ---- Rules -------------------------------------------------------------------------------------

// Full years between two YYYY-MM-DD dates.
export function ageOn(dateOfBirth: string, day: string) {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number) as [number, number, number];
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const abo = (g: BloodGroup) => g.replace(/_(POS|NEG)$/, '');
const rhPositive = (g: BloodGroup) => g.endsWith('_POS');
const antigens = (g: BloodGroup) => new Set(abo(g) === 'O' ? [] : abo(g).split(''));

// Donor groups a recipient of this group may receive, by component.
//   Red cells: every A/B antigen on the donor cells must be the recipient's own; Rh− gets Rh− only.
//   Whole blood: the same ABO group; Rh as for red cells.
//   Plasma (FFP, cryo): the donor plasma must not carry antibodies to the recipient's antigens
//   (AB plasma suits all); Rh does not matter.
//   Platelets: plasma-compatible, and Rh− recipients get Rh− platelets.
export function compatibleDonorGroups(recipient: BloodGroup, component: Component): BloodGroup[] {
  const r = antigens(recipient);
  return BLOOD_GROUPS.filter((donor) => {
    const d = antigens(donor);
    const rhOk = rhPositive(recipient) || !rhPositive(donor);
    if (component === 'WHOLE_BLOOD') return abo(donor) === abo(recipient) && rhOk;
    if (component === 'PRBC') return [...d].every((a) => r.has(a)) && rhOk;
    const plasmaOk = [...r].every((a) => d.has(a));
    return component === 'PLATELETS' ? plasmaOk && rhOk : plasmaOk;
  });
}

export interface Eligibility {
  eligible: boolean;
  reason: string | null;
  nextEligibleOn: string | null;
}

// Whether a donor may give blood on a day: age 18 to 65, the wait since the last donation, any
// deferral recorded at the chair, and not withdrawn (reactive screening).
export function donorEligibility(
  donor: Pick<BloodbankDonor, 'dateOfBirth' | 'lastDonationAt' | 'deferredUntil' | 'deferralReason' | 'isActive'>,
  day: string,
  kind: keyof typeof DONATION_INTERVAL_DAYS = 'WHOLE_BLOOD',
): Eligibility {
  if (!donor.isActive) return { eligible: false, reason: donor.deferralReason ?? 'Withdrawn from donating', nextEligibleOn: null };
  const age = ageOn(isoDay(donor.dateOfBirth)!, day);
  if (age < DONOR_MIN_AGE) return { eligible: false, reason: `Under ${DONOR_MIN_AGE} years old`, nextEligibleOn: null };
  if (age > DONOR_MAX_AGE) return { eligible: false, reason: `Over ${DONOR_MAX_AGE} years old`, nextEligibleOn: null };
  const today = dayDate(day);
  if (donor.deferredUntil && donor.deferredUntil >= today) {
    return { eligible: false, reason: `Deferred: ${donor.deferralReason ?? 'see notes'}`, nextEligibleOn: isoDay(addDays(donor.deferredUntil, 1)) };
  }
  if (donor.lastDonationAt) {
    const next = addDays(donor.lastDonationAt, DONATION_INTERVAL_DAYS[kind]);
    if (next > today) return { eligible: false, reason: `Gave blood on ${isoDay(donor.lastDonationAt)}; ${DONATION_INTERVAL_DAYS[kind]} days must pass`, nextEligibleOn: isoDay(next) };
  }
  return { eligible: true, reason: null, nextEligibleOn: null };
}

// ---- Shapes ------------------------------------------------------------------------------------

async function today(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

function toDonor(d: BloodbankDonor, day: string) {
  return {
    id: d.id,
    donorNumber: d.donorNumber,
    fullName: d.fullName,
    phone: d.phone,
    gender: d.gender,
    bloodGroup: d.bloodGroup,
    dateOfBirth: isoDay(d.dateOfBirth)!,
    lastDonationAt: isoDay(d.lastDonationAt),
    deferredUntil: isoDay(d.deferredUntil),
    deferralReason: d.deferralReason,
    isActive: d.isActive,
    eligibility: donorEligibility(d, day),
    createdAt: d.createdAt,
    version: d.version,
  };
}

function toUnit(u: BloodbankUnit, now: Date) {
  const live = u.status === 'AVAILABLE' || u.status === 'QUARANTINE';
  return {
    id: u.id,
    bagNumber: u.bagNumber,
    donationId: u.donationId,
    component: u.component,
    bloodGroup: u.bloodGroup,
    volumeMl: u.volumeMl,
    collectedAt: u.collectedAt,
    expiresAt: u.expiresAt,
    status: u.status,
    expired: live && u.expiresAt <= now,
    nearExpiry: live && u.expiresAt > now && u.expiresAt <= addDays(now, NEAR_EXPIRY_DAYS[u.component]),
    issuedAt: u.issuedAt,
    issuedToPatientId: u.issuedToPatientId,
    requestId: u.requestId,
    discardedAt: u.discardedAt,
    discardReason: u.discardReason,
    version: u.version,
  };
}

function toDonation(d: BloodbankDonation & { units: BloodbankUnit[]; donor: BloodbankDonor }, now: Date) {
  return {
    id: d.id,
    donor: { id: d.donor.id, donorNumber: d.donor.donorNumber, fullName: d.donor.fullName, bloodGroup: d.donor.bloodGroup },
    kind: d.kind,
    donatedAt: d.donatedAt,
    volumeMl: d.volumeMl,
    hemoglobinGdl: d.hemoglobinGdl === null ? null : Number(d.hemoglobinGdl),
    weightKg: d.weightKg === null ? null : Number(d.weightKg),
    screeningStatus: d.screeningStatus,
    screenedAt: d.screenedAt,
    screeningNote: d.screeningNote,
    note: d.note,
    units: d.units.map((u) => toUnit(u, now)),
    version: d.version,
  };
}

type PatientRef = { id: string; mrn: string; fullName: string };

function toRequest(r: RequestWithDetail, patient: PatientRef | undefined, names: Map<string, string>) {
  return {
    id: r.id,
    requestNumber: r.requestNumber,
    patient: patient ?? { id: r.patientId, mrn: '', fullName: 'Unknown patient' },
    bloodGroup: r.bloodGroup,
    component: r.component,
    unitsRequested: r.unitsRequested,
    unitsIssued: r.unitsIssued,
    urgency: r.urgency,
    status: r.status,
    indication: r.indication,
    requiredBy: r.requiredBy,
    cancelledAt: r.cancelledAt,
    cancelReason: r.cancelReason,
    createdAt: r.createdAt,
    crossmatches: r.crossmatches.map((c) => ({
      id: c.id,
      unitId: c.unitId,
      bagNumber: c.unit.bagNumber,
      bloodGroup: c.unit.bloodGroup,
      result: c.result,
      testedBy: { id: c.testedBy, name: names.get(c.testedBy) ?? null },
      testedAt: c.testedAt,
      note: c.note,
    })),
    issuedUnits: r.units.map((u) => ({ id: u.id, bagNumber: u.bagNumber, bloodGroup: u.bloodGroup, component: u.component, issuedAt: u.issuedAt, issuedByName: u.issuedBy ? (names.get(u.issuedBy) ?? null) : null })),
    reactions: r.reactions.map((x) => ({ id: x.id, unitId: x.unitId, bagNumber: x.unit.bagNumber, reaction: x.reaction, severity: x.severity, occurredAt: x.occurredAt, note: x.note })),
    version: r.version,
  };
}

async function presentRequests(ctx: AuthedContext, rows: RequestWithDetail[]) {
  const patients = await patientsService.briefs(ctx, rows.map((r) => r.patientId));
  const names = await usersService.names(ctx, rows.flatMap((r) => [...r.crossmatches.map((c) => c.testedBy), ...r.units.map((u) => u.issuedBy)]));
  return rows.map((r) => toRequest(r, patients.get(r.patientId), names));
}

const presentRequest = async (ctx: AuthedContext, row: RequestWithDetail) => (await presentRequests(ctx, [row]))[0]!;

async function donorOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findDonor(ctx.user.branchId, id, db);
  if (!row) throw notFound('Donor');
  return row;
}

async function requestOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findRequest(ctx.user.branchId, id, db);
  if (!row) throw notFound('Blood request');
  return row;
}

async function unitOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findUnit(ctx.user.branchId, id, db);
  if (!row) throw notFound('Blood unit');
  return row;
}

// Whole blood gives whole blood, or is split into red cells, plasma, platelets and cryo.
// Apheresis collects platelets or plasma only.
function assertComponents(kind: CreateDonationInput['kind'], components: Component[]) {
  if (kind === 'APHERESIS' && components.some((c) => c !== 'PLATELETS' && c !== 'FFP')) {
    throw businessRule('INVALID_COMPONENTS', 'Apheresis collects platelets or plasma only.');
  }
  if (kind === 'WHOLE_BLOOD' && components.includes('WHOLE_BLOOD') && components.length > 1) {
    throw businessRule('INVALID_COMPONENTS', 'Keep the bag as whole blood, or split it into components, not both.');
  }
}

export const bloodbankService = {
  // ---- Donors ----------------------------------------------------------------------------------

  async listDonors(ctx: AuthedContext, query: ListDonorsQuery) {
    const day = await today(ctx);
    const t = dayDate(day);
    const [y, m, d] = day.split('-');
    const eligibility = query.eligible
      ? {
          today: t,
          lastDonationBefore: addDays(t, -DONATION_INTERVAL_DAYS.WHOLE_BLOOD),
          // Born after this day is under 66; on or before the other is 18 or more.
          bornAfter: dayDate(`${Number(y) - DONOR_MAX_AGE - 1}-${m}-${d}`),
          bornBefore: dayDate(`${Number(y) - DONOR_MIN_AGE}-${m}-${d}`),
        }
      : null;
    const { rows, total } = await repo.listDonors(ctx.user.branchId, query, eligibility);
    return toPage(rows.map((r) => toDonor(r, day)), total, query);
  },

  async getDonor(ctx: AuthedContext, id: string) {
    return toDonor(await donorOrThrow(ctx, id), await today(ctx));
  },

  async registerDonor(ctx: AuthedContext, input: CreateDonorInput) {
    const day = await today(ctx);
    const age = ageOn(input.dateOfBirth, day);
    if (age < DONOR_MIN_AGE || age > DONOR_MAX_AGE) throw businessRule('DONOR_AGE', `Donors must be ${DONOR_MIN_AGE} to ${DONOR_MAX_AGE} years old. This person is ${age}.`);
    if (input.lastDonationAt && input.lastDonationAt > day) throw businessRule('INVALID_DATE', 'The last donation date is in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const same = await repo.findDonorByPhone(ctx.user.branchId, input.phone.slice(-10), tx);
      if (same) throw businessRule('DUPLICATE_DONOR', `${same.fullName} (${same.donorNumber}) is already registered with this phone number.`, { donorId: same.id });
      const donorNumber = await settingsService.nextId(ctx, 'blood_donor', tx);
      const created = await repo.createDonor(
        {
          ...scope(ctx),
          ...stamp(ctx),
          donorNumber,
          fullName: input.fullName,
          phone: input.phone,
          gender: input.gender,
          bloodGroup: input.bloodGroup,
          dateOfBirth: dayDate(input.dateOfBirth),
          lastDonationAt: input.lastDonationAt ? dayDate(input.lastDonationAt) : null,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'blood_donor', entityId: created.id, summary: `Registered blood donor ${donorNumber}` }, tx);
      return created;
    });
    return toDonor(row, day);
  },

  async updateDonor(ctx: AuthedContext, id: string, input: UpdateDonorInput) {
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const before = await donorOrThrow(ctx, id, tx);
      assertVersion('donor', before, input.version);
      const after = await repo.updateDonor(
        id,
        {
          fullName: input.fullName,
          phone: input.phone,
          gender: input.gender,
          bloodGroup: input.bloodGroup,
          dateOfBirth: dayDate(input.dateOfBirth),
          lastDonationAt: input.lastDonationAt ? dayDate(input.lastDonationAt) : null,
          deferredUntil: input.deferredUntil ? dayDate(input.deferredUntil) : null,
          deferralReason: input.deferredUntil ? input.deferralReason : null,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const fields = ['fullName', 'gender', 'bloodGroup', 'dateOfBirth', 'lastDonationAt', 'deferredUntil', 'deferralReason'] as const;
      // The phone is compared but not written to the audit log.
      const changes = diffChanges(before, after, fields);
      const phoneChanged = before.phone !== after.phone;
      await auditService.record(
        ctx,
        { action: 'update', entity: 'blood_donor', entityId: id, summary: `Updated blood donor ${before.donorNumber}${phoneChanged ? ' (phone changed)' : ''}`, changes },
        tx,
      );
      return after;
    });
    return toDonor(row, day);
  },

  // ---- Donations -------------------------------------------------------------------------------

  async listDonations(ctx: AuthedContext, query: ListDonationsQuery) {
    const { rows, total } = await repo.listDonations(ctx.user.branchId, query);
    const now = new Date();
    return toPage(rows.map((r) => toDonation(r, now)), total, query);
  },

  async getDonation(ctx: AuthedContext, id: string) {
    const row = await repo.findDonation(ctx.user.branchId, id);
    if (!row) throw notFound('Donation');
    return toDonation(row, new Date());
  },

  // Records a donation and makes its bags, held in quarantine until screening is back.
  async recordDonation(ctx: AuthedContext, input: CreateDonationInput) {
    const day = await today(ctx);
    assertComponents(input.kind, input.components.map((c) => c.component));
    if (input.hemoglobinGdl !== null && input.hemoglobinGdl < MIN_HEMOGLOBIN_GDL) {
      throw businessRule('DONOR_DEFERRED', `Haemoglobin ${input.hemoglobinGdl} g/dL is below ${MIN_HEMOGLOBIN_GDL}. Defer the donor.`);
    }
    if (input.weightKg !== null && input.weightKg < MIN_WEIGHT_KG) throw businessRule('DONOR_DEFERRED', `Donors must weigh at least ${MIN_WEIGHT_KG} kg.`);
    const donationId = await prisma.$transaction(async (tx) => {
      await repo.lockDonor(input.donorId, tx);
      const donor = await donorOrThrow(ctx, input.donorId, tx);
      const eligibility = donorEligibility(donor, day, input.kind);
      if (!eligibility.eligible) {
        throw businessRule('DONOR_DEFERRED', `${donor.fullName} cannot donate today: ${eligibility.reason}.`, { nextEligibleOn: eligibility.nextEligibleOn });
      }
      const now = new Date();
      const units = [];
      for (const c of input.components) {
        units.push({
          ...scope(ctx),
          ...stamp(ctx),
          bagNumber: await settingsService.nextId(ctx, 'blood_bag', tx),
          component: c.component,
          bloodGroup: donor.bloodGroup,
          volumeMl: c.volumeMl,
          collectedAt: now,
          expiresAt: addDays(now, SHELF_LIFE_DAYS[c.component]),
        });
      }
      const created = await repo.createDonation(
        {
          ...scope(ctx),
          ...stamp(ctx),
          donorId: donor.id,
          kind: input.kind,
          donatedAt: now,
          volumeMl: input.volumeMl,
          hemoglobinGdl: input.hemoglobinGdl,
          weightKg: input.weightKg,
          note: input.note,
          units: { create: units },
        },
        tx,
      );
      await repo.updateDonor(donor.id, { lastDonationAt: dayDate(day), updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'blood_donation',
          entityId: created.id,
          summary: `Recorded donation from ${donor.donorNumber}: ${units.map((u) => `${u.bagNumber} ${COMPONENT_WORDS[u.component]}`).join(', ')}`,
        },
        tx,
      );
      return created.id;
    });
    return this.getDonation(ctx, donationId);
  },

  // Screening result for the donation's bags: non-reactive releases them to stock, reactive
  // discards them and withdraws the donor (for counselling).
  async screenDonation(ctx: AuthedContext, id: string, input: ScreenDonationInput) {
    await prisma.$transaction(async (tx) => {
      const before = await repo.findDonation(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Donation');
      assertVersion('donation', before, input.version);
      if (before.screeningStatus !== 'PENDING') throw businessRule('ALREADY_SCREENED', 'The screening result of this donation is already recorded.');
      const now = new Date();
      await repo.updateDonation(id, { screeningStatus: input.status, screenedAt: now, screenedBy: ctx.user.id, screeningNote: input.note, updatedBy: ctx.user.id }, input.version, tx);
      if (input.status === 'NON_REACTIVE') {
        await repo.releaseDonationUnits(id, { status: 'AVAILABLE', updatedBy: ctx.user.id }, tx);
      } else {
        await repo.releaseDonationUnits(id, { status: 'DISCARDED', discardedAt: now, discardReason: 'Reactive on screening', updatedBy: ctx.user.id }, tx);
        await repo.updateDonor(before.donorId, { isActive: false, deferralReason: 'Reactive screening result: refer for counselling', updatedBy: ctx.user.id }, undefined, tx);
      }
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'blood_donation',
          entityId: id,
          summary: input.status === 'NON_REACTIVE' ? `Screening non-reactive: released ${before.units.length} bag(s) to stock` : `Screening reactive: discarded ${before.units.length} bag(s)`,
          changes: { screeningStatus: { from: before.screeningStatus, to: input.status } },
        },
        tx,
      );
    });
    return this.getDonation(ctx, id);
  },

  // ---- Stock -----------------------------------------------------------------------------------

  async listUnits(ctx: AuthedContext, query: ListUnitsQuery) {
    const now = new Date();
    let match: { component: Component; groups: BloodGroup[] } | null = null;
    if (query.forRequest) {
      const request = await requestOrThrow(ctx, query.forRequest);
      match = { component: request.component, groups: compatibleDonorGroups(request.bloodGroup, request.component) };
    }
    // Near expiry for the list filter uses the longest window; each row is flagged by its own.
    const nearBefore = query.nearExpiry ? addDays(now, query.component ? NEAR_EXPIRY_DAYS[query.component] : Math.max(...Object.values(NEAR_EXPIRY_DAYS))) : null;
    const { rows, total } = await repo.listUnits(ctx.user.branchId, query, now, nearBefore, match);
    return toPage(rows.map((r) => toUnit(r, now)), total, query);
  },

  // Units on hand by blood group and component: available (in date), near expiry, expired
  // (still to be discarded) and in quarantine.
  async stock(ctx: AuthedContext) {
    const now = new Date();
    const rows = await repo.stockCounts(ctx.user.branchId);
    const cells = new Map<string, { bloodGroup: BloodGroup; component: Component; available: number; nearExpiry: number; expired: number; quarantine: number }>();
    for (const g of BLOOD_GROUPS) for (const c of COMPONENTS) cells.set(`${g}:${c}`, { bloodGroup: g, component: c, available: 0, nearExpiry: 0, expired: 0, quarantine: 0 });
    for (const r of rows) {
      const cell = cells.get(`${r.bloodGroup}:${r.component}`)!;
      if (r.status === 'QUARANTINE') cell.quarantine += 1;
      else if (r.expiresAt <= now) cell.expired += 1;
      else {
        cell.available += 1;
        if (r.expiresAt <= addDays(now, NEAR_EXPIRY_DAYS[r.component])) cell.nearExpiry += 1;
      }
    }
    const list = [...cells.values()];
    return {
      cells: list,
      totals: {
        available: list.reduce((s, c) => s + c.available, 0),
        nearExpiry: list.reduce((s, c) => s + c.nearExpiry, 0),
        expired: list.reduce((s, c) => s + c.expired, 0),
        quarantine: list.reduce((s, c) => s + c.quarantine, 0),
        openRequests: await repo.countOpenRequests(ctx.user.branchId),
      },
    };
  },

  async discardUnit(ctx: AuthedContext, id: string, version: number, reason: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await unitOrThrow(ctx, id, tx);
      assertVersion('blood unit', before, version);
      if (before.status === 'ISSUED') throw businessRule('UNIT_ISSUED', 'This unit was issued to a patient. Record a transfusion reaction instead.');
      if (before.status === 'DISCARDED') throw businessRule('UNIT_DISCARDED', 'This unit is already discarded.');
      const after = await repo.updateUnit(id, { status: 'DISCARDED', discardedAt: new Date(), discardReason: reason, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'blood_unit', entityId: id, summary: `Discarded bag ${before.bagNumber}: ${reason}`, changes: { status: { from: before.status, to: 'DISCARDED' } } },
        tx,
      );
      return after;
    });
    return toUnit(row, new Date());
  },

  // ---- Requests --------------------------------------------------------------------------------

  async listRequests(ctx: AuthedContext, query: ListRequestsQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.listRequests(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'blood_request', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed blood requests of a patient' });
    }
    return toPage(await presentRequests(ctx, rows), total, query);
  },

  async getRequest(ctx: AuthedContext, id: string) {
    const row = await requestOrThrow(ctx, id);
    const request = await presentRequest(ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'blood_request', entityId: id, patientId: row.patientId, summary: `Viewed blood request ${row.requestNumber}` });
    return request;
  },

  async createRequest(ctx: AuthedContext, input: CreateRequestInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    if (patient.deceasedAt) throw businessRule('PATIENT_DECEASED', 'This patient has died.');
    const row = await prisma.$transaction(async (tx) => {
      const requestNumber = await settingsService.nextId(ctx, 'blood_request', tx);
      const created = await repo.createRequest(
        {
          ...scope(ctx),
          ...stamp(ctx),
          requestNumber,
          patientId: patient.id,
          bloodGroup: input.bloodGroup,
          component: input.component,
          unitsRequested: input.units,
          urgency: input.urgency,
          indication: input.indication,
          requiredBy: input.requiredBy,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'blood_request',
          entityId: created.id,
          patientId: patient.id,
          summary: `Requested ${input.units} unit(s) of ${COMPONENT_WORDS[input.component]} ${GROUP_WORDS[input.bloodGroup]} (${input.urgency.toLowerCase()}) for ${patient.fullName} (${patient.mrn}): ${requestNumber}`,
        },
        tx,
      );
      return created;
    });
    return presentRequest(ctx, row);
  },

  async cancelRequest(ctx: AuthedContext, id: string, version: number, reason: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await requestOrThrow(ctx, id, tx);
      assertVersion('blood request', before, version);
      if (before.status !== 'OPEN') throw businessRule('REQUEST_CLOSED', 'Only an open request can be cancelled.');
      const after = await repo.updateRequest(id, { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'blood_request', entityId: id, patientId: before.patientId, summary: `Cancelled blood request ${before.requestNumber}: ${reason}`, changes: { status: { from: 'OPEN', to: 'CANCELLED' } } },
        tx,
      );
      return after;
    });
    return presentRequest(ctx, row);
  },

  // A cross-match of one bag against the patient's sample, recorded by whoever did it. Only an
  // available, in-date bag of the requested component and a suitable group can be tested.
  async crossmatch(ctx: AuthedContext, requestId: string, input: CrossmatchInput) {
    const row = await prisma.$transaction(async (tx) => {
      const request = await requestOrThrow(ctx, requestId, tx);
      if (request.status !== 'OPEN') throw businessRule('REQUEST_CLOSED', 'This request is no longer open.');
      const unit = await unitOrThrow(ctx, input.unitId, tx);
      if (unit.status !== 'AVAILABLE') throw businessRule('UNIT_NOT_AVAILABLE', `Bag ${unit.bagNumber} is not in stock (${unit.status.toLowerCase()}).`);
      if (unit.expiresAt <= new Date()) throw businessRule('UNIT_EXPIRED', `Bag ${unit.bagNumber} has expired. Discard it.`);
      if (unit.component !== request.component) throw businessRule('WRONG_COMPONENT', `Bag ${unit.bagNumber} is ${COMPONENT_WORDS[unit.component]}; the request is for ${COMPONENT_WORDS[request.component]}.`);
      if (!compatibleDonorGroups(request.bloodGroup, request.component).includes(unit.bloodGroup)) {
        throw businessRule('GROUP_INCOMPATIBLE', `${GROUP_WORDS[unit.bloodGroup]} ${COMPONENT_WORDS[unit.component]} is not suitable for a ${GROUP_WORDS[request.bloodGroup]} patient.`);
      }
      const now = new Date();
      await repo.createCrossmatch(
        { ...scope(ctx), ...stamp(ctx), requestId, unitId: unit.id, patientId: request.patientId, result: input.result, testedBy: ctx.user.id, testedAt: now, note: input.note },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'blood_crossmatch',
          entityId: requestId,
          patientId: request.patientId,
          summary: `Cross-matched bag ${unit.bagNumber} for request ${request.requestNumber}: ${input.result.toLowerCase()}`,
        },
        tx,
      );
      return requestOrThrow(ctx, requestId, tx);
    });
    return presentRequest(ctx, row);
  },

  // Issues a cross-matched compatible bag to the request's patient. The bag is claimed with a
  // conditional update, so two issues of the same bag cannot both succeed.
  async issue(ctx: AuthedContext, requestId: string, version: number, unitId: string) {
    const row = await prisma.$transaction(async (tx) => {
      const request = await requestOrThrow(ctx, requestId, tx);
      assertVersion('blood request', request, version);
      if (request.status !== 'OPEN') throw businessRule('REQUEST_CLOSED', 'This request is no longer open.');
      if (request.unitsIssued >= request.unitsRequested) throw businessRule('REQUEST_FULFILLED', 'Every unit asked for is already issued.');
      const unit = await unitOrThrow(ctx, unitId, tx);
      if (unit.status !== 'AVAILABLE') throw businessRule('UNIT_NOT_AVAILABLE', `Bag ${unit.bagNumber} is not in stock (${unit.status.toLowerCase()}).`);
      const now = new Date();
      if (unit.expiresAt <= now) throw businessRule('UNIT_EXPIRED', `Bag ${unit.bagNumber} has expired. Discard it.`);
      const match = await repo.latestCrossmatch(requestId, unitId, tx);
      if (!match) throw businessRule('NOT_CROSSMATCHED', `Bag ${unit.bagNumber} has not been cross-matched for this patient.`);
      if (match.result !== 'COMPATIBLE') throw businessRule('CROSSMATCH_INCOMPATIBLE', `Bag ${unit.bagNumber} was incompatible on cross-match. Do not issue it.`);
      const claimed = await repo.claimUnit(unitId, { issuedAt: now, issuedBy: ctx.user.id, issuedToPatientId: request.patientId, requestId, updatedBy: ctx.user.id }, tx);
      if (claimed === 0) throw businessRule('UNIT_NOT_AVAILABLE', `Bag ${unit.bagNumber} was just issued by someone else.`);
      const issued = request.unitsIssued + 1;
      const after = await repo.updateRequest(requestId, { unitsIssued: issued, status: issued >= request.unitsRequested ? 'FULFILLED' : 'OPEN', updatedBy: ctx.user.id }, version, tx);
      // TODO(billing): billing has no general "add a charge to this patient's bill" API yet
      // (changeRunningBill needs an IPD running bill id and prices lines as PHARMACY;
      // createSaleBill is pharmacy-only). Billing should subscribe to this event and add the
      // charge; see backend/wave3-snippets/bloodbank.md.
      await publish(
        ctx,
        {
          name: 'BloodbankUnitIssued',
          requestId,
          requestNumber: request.requestNumber,
          unitId,
          bagNumber: unit.bagNumber,
          component: unit.component,
          bloodGroup: unit.bloodGroup,
          patientId: request.patientId,
          branchId: ctx.user.branchId,
          hospitalId: ctx.user.hospitalId,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'blood_unit',
          entityId: unitId,
          patientId: request.patientId,
          summary: `Issued bag ${unit.bagNumber} (${GROUP_WORDS[unit.bloodGroup]} ${COMPONENT_WORDS[unit.component]}) on request ${request.requestNumber}`,
          changes: { status: { from: 'AVAILABLE', to: 'ISSUED' } },
        },
        tx,
      );
      return after;
    });
    return presentRequest(ctx, row);
  },

  // A transfusion reaction to a bag issued on this request. Kept for good; never edited.
  async recordReaction(ctx: AuthedContext, requestId: string, input: ReactionInput) {
    if (input.occurredAt > new Date(Date.now() + 5 * 60_000)) throw businessRule('INVALID_DATE', 'The reaction time is in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const request = await requestOrThrow(ctx, requestId, tx);
      const unit = request.units.find((u) => u.id === input.unitId);
      if (!unit) throw businessRule('UNIT_NOT_ISSUED', 'This bag was not issued on this request.');
      await repo.createReaction(
        { ...scope(ctx), ...stamp(ctx), requestId, unitId: unit.id, patientId: request.patientId, reaction: input.reaction, severity: input.severity, occurredAt: input.occurredAt, note: input.note },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'transfusion_reaction',
          entityId: requestId,
          patientId: request.patientId,
          summary: `Recorded ${input.severity.toLowerCase()} transfusion reaction to bag ${unit.bagNumber}: ${input.reaction}`,
        },
        tx,
      );
      const after = await repo.findRequest(ctx.user.branchId, requestId, tx);
      if (!after) throw staleRecord('blood request');
      return after;
    });
    return presentRequest(ctx, row);
  },
};
