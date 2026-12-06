import { auditService, diffChanges } from '../../audit/index.ts';
import { AppError, businessRule, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { publish } from '../../common/events.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { PatientVitals } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { idProofColumns, idProofHash } from './id-proof.ts';
import { flagVitals } from './vitals-flags.ts';
import { patientsRepository as repo, type PatientProfileRow } from './patients.repository.ts';
import type {
  MergePatientsInput,
  MedicalHistoryInput,
  RecordVitalsInput,
  RegisterPatientInput,
  SearchPatientsQuery,
  UpdatePatientInput,
} from './patients.schemas.ts';

const DEMOGRAPHIC_FIELDS = [
  'firstName', 'middleName', 'lastName', 'gender', 'dateOfBirth', 'dobIsEstimated', 'phone', 'alternatePhone', 'email',
  'addressLine1', 'addressLine2', 'city', 'state', 'postalCode',
  'emergencyContactName', 'emergencyContactRelation', 'emergencyContactPhone',
  'category', 'categoryCardNumber', 'corporateName', 'abhaNumber', 'abhaAddress',
  'insurerName', 'insurancePolicyNumber', 'insuranceValidUntil',
] as const;

const dateOrNull = (value: string | null | undefined) => (value ? new Date(`${value}T00:00:00Z`) : null);

// Category, ABHA and insurance columns from register/update input. Undefined leaves a column as it is.
function payerColumns(input: {
  category?: RegisterPatientInput['category'];
  categoryCardNumber?: string | null;
  corporateName?: string | null;
  abhaNumber?: string | null;
  abhaAddress?: string | null;
  insurerName?: string | null;
  insurancePolicyNumber?: string | null;
  insuranceValidUntil?: string | null;
}) {
  return {
    category: input.category,
    categoryCardNumber: input.categoryCardNumber,
    corporateName: input.category !== undefined && input.category !== 'CORPORATE' ? null : input.corporateName,
    abhaNumber: input.abhaNumber,
    abhaAddress: input.abhaAddress,
    insurerName: input.insurerName,
    insurancePolicyNumber: input.insurancePolicyNumber,
    insuranceValidUntil: input.insuranceValidUntil === undefined ? undefined : dateOrNull(input.insuranceValidUntil),
  };
}

// 12-3456-7890-1234
export function formatAbha(abha: string | null) {
  return abha ? `${abha.slice(0, 2)}-${abha.slice(2, 6)}-${abha.slice(6, 10)}-${abha.slice(10)}` : null;
}

// ---- Mapping rows to API shapes -------------------------------------------

export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function fullNameOf(firstName: string, middleName: string | null, lastName: string | null) {
  return [firstName, middleName, lastName].filter(Boolean).join(' ');
}

// From an age in years: today's date that many years ago, marked as estimated.
function birthDate(input: { dateOfBirth?: string; ageYears?: number }) {
  if (input.dateOfBirth) return { dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00Z`), dobIsEstimated: false };
  if (input.ageYears === undefined) return null;
  const today = new Date();
  return { dateOfBirth: new Date(Date.UTC(today.getUTCFullYear() - input.ageYears, today.getUTCMonth(), today.getUTCDate())), dobIsEstimated: true };
}

const num = (value: { toNumber(): number } | null) => (value === null ? null : value.toNumber());

// Flags are judged for the patient's age when the reading was taken.
export function toVitals(row: PatientVitals, dateOfBirth: Date, names?: Map<string, string>) {
  const reading = {
    systolic: row.systolic,
    diastolic: row.diastolic,
    pulse: row.pulse,
    respiratoryRate: row.respiratoryRate,
    temperatureC: num(row.temperatureC),
    spo2: row.spo2,
  };
  return {
    flags: flagVitals(reading, dateOfBirth, row.recordedAt),
    id: row.id,
    recordedAt: row.recordedAt,
    systolic: row.systolic,
    diastolic: row.diastolic,
    pulse: row.pulse,
    respiratoryRate: row.respiratoryRate,
    temperatureC: num(row.temperatureC),
    spo2: row.spo2,
    weightKg: num(row.weightKg),
    heightCm: num(row.heightCm),
    notes: row.notes,
    recordedBy: row.createdBy ? { id: row.createdBy, name: names?.get(row.createdBy) ?? null } : null,
  };
}

function toProfile(row: PatientProfileRow) {
  return {
    id: row.id,
    mrn: row.mrn,
    version: row.version,
    firstName: row.firstName,
    middleName: row.middleName,
    lastName: row.lastName,
    fullName: row.fullName,
    gender: row.gender,
    dateOfBirth: isoDate(row.dateOfBirth),
    dobIsEstimated: row.dobIsEstimated,
    phone: row.phone,
    alternatePhone: row.alternatePhone,
    email: row.email,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    state: row.state,
    postalCode: row.postalCode,
    // Only the last 4 characters ever leave the server.
    idProof: row.idProofType ? { type: row.idProofType, last4: row.idProofLast4 } : null,
    emergencyContact: row.emergencyContactName
      ? { name: row.emergencyContactName, relation: row.emergencyContactRelation, phone: row.emergencyContactPhone }
      : null,
    category: row.category,
    categoryCardNumber: row.categoryCardNumber,
    corporateName: row.corporateName,
    abha: row.abhaNumber || row.abhaAddress ? { number: formatAbha(row.abhaNumber), address: row.abhaAddress, verifiedAt: row.abhaVerifiedAt } : null,
    hasPhoto: row.photoKey !== null,
    insurance: row.insurerName
      ? { insurerName: row.insurerName, policyNumber: row.insurancePolicyNumber, validUntil: row.insuranceValidUntil ? isoDate(row.insuranceValidUntil) : null }
      : null,
    deceasedAt: row.deceasedAt,
    bloodGroup: row.bloodGroup,
    noKnownAllergies: row.noKnownAllergies,
    allergies: row.allergies.map(({ id, kind, allergen, reaction, severity }) => ({ id, kind, allergen, reaction, severity })),
    conditions: row.historyItems
      .filter((h) => h.kind === 'CHRONIC_CONDITION')
      .map(({ id, description, icd10Code, year, notes }) => ({ id, description, icd10Code, year, notes })),
    surgeries: row.historyItems
      .filter((h) => h.kind === 'PAST_SURGERY')
      .map(({ id, description, icd10Code, year, notes }) => ({ id, description, icd10Code, year, notes })),
    latestVitals: row.vitals[0] ? toVitals(row.vitals[0], row.dateOfBirth) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toSummary(row: { id: string; mrn: string; fullName: string; gender: string; dateOfBirth: Date; dobIsEstimated: boolean; phone: string; city: string | null; category?: string; createdAt: Date }) {
  return { ...row, category: row.category ?? 'GENERAL', dateOfBirth: isoDate(row.dateOfBirth) };
}

// A merged-away record answers with where the patient's record is now, so the web app can open it.
async function notFoundOrMerged(ctx: AuthedContext, id: string): Promise<never> {
  const merged = await repo.findMerged(ctx.user.hospitalId, id);
  if (merged?.mergedIntoId) {
    const kept = await repo.findPatient(ctx.user.hospitalId, merged.mergedIntoId);
    throw new AppError(404, 'PATIENT_MERGED', `This record was merged into ${kept?.mrn ?? 'another record'}.`, { mergedIntoId: merged.mergedIntoId, mrn: kept?.mrn ?? null });
  }
  throw notFound('Patient');
}

async function profileOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findProfile(ctx.user.hospitalId, id, db);
  if (!row) return notFoundOrMerged(ctx, id);
  return row;
}

function maskedProof(row: { idProofType: string | null; idProofLast4: string | null }) {
  return row.idProofType ? `${row.idProofType} ending ${row.idProofLast4}` : null;
}

// ---- Service ---------------------------------------------------------------

export const patientsService = {
  // ---- For other modules (billing, OPD, IPD ...) ----

  // An active patient's id, MRN and name, or 404. Does not audit: the caller audits the record
  // it is reading or writing, with this patientId.
  async brief(ctx: AuthedContext, id: string, db: Db = prisma) {
    const row = await repo.findPatient(ctx.user.hospitalId, id, db);
    if (!row) throw notFound('Patient');
    return {
      id: row.id,
      mrn: row.mrn,
      fullName: row.fullName,
      firstName: row.firstName,
      gender: row.gender,
      phone: row.phone,
      dateOfBirth: isoDate(row.dateOfBirth),
      // Billing picks the tariff from these.
      category: row.category,
      categoryCardNumber: row.categoryCardNumber,
      corporateName: row.corporateName,
      insurerName: row.insurerName,
      deceasedAt: row.deceasedAt,
    };
  },

  // Called by IPD (death summary), emergency and mortuary. Idempotent.
  async markDeceased(ctx: AuthedContext, id: string, at: Date, db: Db) {
    const row = await repo.findPatient(ctx.user.hospitalId, id, db);
    if (!row) throw notFound('Patient');
    if (row.deceasedAt) return;
    await repo.update(id, { deceasedAt: at, updatedBy: ctx.user.id }, db);
    await auditService.record(ctx, { action: 'update', entity: 'patient', entityId: id, patientId: id, summary: `Recorded death of ${row.fullName} (${row.mrn})` }, db);
  },

  // id -> { id, mrn, fullName } for lists.
  async briefs(ctx: AuthedContext, ids: string[]) {
    const unique = [...new Set(ids)];
    const rows = unique.length > 0 ? await repo.findBriefs(ctx.user.hospitalId, unique) : [];
    return new Map(rows.map((r) => [r.id, r]));
  },

  async search(ctx: AuthedContext, query: SearchPatientsQuery) {
    const { rows, total } = await repo.search(ctx.user.hospitalId, query);
    return toPage(rows.map(toSummary), total, query);
  },

  async register(ctx: AuthedContext, input: RegisterPatientInput) {
    const birth = birthDate(input)!;
    const fullName = fullNameOf(input.firstName, input.middleName, input.lastName);

    if (!input.confirmNotDuplicate) {
      const proofHash = input.idProof ? idProofHash(input.idProof.type, input.idProof.number) : null;
      const matches = await repo.findPossibleDuplicates(ctx.user.hospitalId, {
        idProofHash: proofHash,
        abhaNumber: input.abhaNumber,
        phone: input.phone,
        fullName,
        birthYear: birth.dateOfBirth.getUTCFullYear(),
      });
      if (matches.length > 0) {
        const candidates = matches.map(({ idProofHash: hash, abhaNumber, ...m }) => ({
          ...toSummary(m),
          reasons: [
            ...(proofHash && hash === proofHash ? ['Same ID proof'] : []),
            ...(input.abhaNumber && abhaNumber === input.abhaNumber ? ['Same ABHA number'] : []),
            ...(m.phone.slice(-10) === input.phone.slice(-10) ? ['Same phone number'] : []),
            ...(m.fullName.toLowerCase() === fullName.toLowerCase() ? ['Same name and similar age'] : []),
          ],
        }));
        throw new AppError(409, 'POSSIBLE_DUPLICATES', 'This patient may already be registered. Check the matches before registering again.', { candidates });
      }
    }

    const ec = input.emergencyContact;
    const created = await prisma.$transaction(async (tx) => {
      const mrn = await settingsService.nextId(ctx, 'patient_mrn', tx);
      const patient = await repo.create(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          mrn,
          firstName: input.firstName,
          middleName: input.middleName,
          lastName: input.lastName,
          fullName,
          gender: input.gender,
          ...birth,
          phone: input.phone,
          alternatePhone: input.alternatePhone,
          email: input.email,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          ...idProofColumns(input.idProof),
          emergencyContactName: ec?.name ?? null,
          emergencyContactRelation: ec?.relation ?? null,
          emergencyContactPhone: ec?.phone ?? null,
          ...payerColumns(input),
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'patient',
          entityId: patient.id,
          patientId: patient.id,
          summary: `Registered ${patient.fullName} (${mrn})${input.confirmNotDuplicate ? ' after duplicate warning' : ''}`,
        },
        tx,
      );
      return patient;
    });
    return toProfile(await profileOrThrow(ctx, created.id));
  },

  // Emergency quick registration, for a patient who may be unconscious or unidentified. Whatever
  // is known is saved: an unknown name gets the given placeholder, an unknown phone is stored
  // empty, and the date of birth is estimated from an approximate age. No duplicate check: the
  // desk completes the details later with update(), and the emergency case records that they are
  // incomplete until then. Runs in the caller's transaction.
  async registerEmergency(
    ctx: AuthedContext,
    input: { firstName: string | null; lastName: string | null; gender: RegisterPatientInput['gender']; ageYears: number; phone: string | null; placeholderName: string },
    db: Db,
  ) {
    const firstName = input.firstName || input.placeholderName;
    const lastName = input.firstName ? input.lastName : null;
    const mrn = await settingsService.nextId(ctx, 'patient_mrn', db);
    const patient = await repo.create(
      {
        hospitalId: ctx.user.hospitalId,
        branchId: ctx.user.branchId,
        mrn,
        firstName,
        lastName,
        fullName: fullNameOf(firstName, null, lastName),
        gender: input.gender,
        ...birthDate({ ageYears: input.ageYears })!,
        phone: input.phone ?? '',
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
      },
      db,
    );
    await auditService.record(
      ctx,
      { action: 'create', entity: 'patient', entityId: patient.id, patientId: patient.id, summary: `Registered ${patient.fullName} (${mrn}) from emergency, details incomplete` },
      db,
    );
    return { id: patient.id, mrn: patient.mrn, fullName: patient.fullName, version: patient.version };
  },

  // Every view of a patient record is audited.
  async getProfile(ctx: AuthedContext, id: string) {
    const row = await profileOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'patient', entityId: id, patientId: id, summary: `Viewed ${row.fullName} (${row.mrn})` });
    return toProfile(row);
  },

  async allergies(ctx: AuthedContext, id: string): Promise<string[]> {
    const row = await repo.findProfile(ctx.user.hospitalId, id);
    return row ? row.allergies.map((a: { allergen: string }) => a.allergen) : [];
  },

  async update(ctx: AuthedContext, id: string, input: UpdatePatientInput) {
    await prisma.$transaction(async (tx) => {
      const before = await repo.findPatient(ctx.user.hospitalId, id, tx);
      if (!before) throw notFound('Patient');
      assertVersion('patient record', before, input.version);

      const firstName = input.firstName ?? before.firstName;
      const middleName = input.middleName !== undefined ? input.middleName : before.middleName;
      const lastName = input.lastName !== undefined ? input.lastName : before.lastName;
      const ec = input.emergencyContact;
      const after = await repo.update(
        id,
        {
          firstName,
          middleName,
          lastName,
          fullName: fullNameOf(firstName, middleName, lastName),
          gender: input.gender,
          ...(birthDate(input) ?? {}),
          phone: input.phone,
          alternatePhone: input.alternatePhone,
          email: input.email,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          ...(input.idProof !== undefined ? idProofColumns(input.idProof) : {}),
          ...(ec !== undefined
            ? { emergencyContactName: ec?.name ?? null, emergencyContactRelation: ec?.relation ?? null, emergencyContactPhone: ec?.phone ?? null }
            : {}),
          ...payerColumns(input),
          updatedBy: ctx.user.id,
        },
        tx,
        input.version,
      );

      const changes = diffChanges(before, after, DEMOGRAPHIC_FIELDS) ?? {};
      // The ID number itself never goes into the audit log, only its masked form.
      if (before.idProofHash !== after.idProofHash) changes.idProof = { from: maskedProof(before), to: maskedProof(after) };
      if (Object.keys(changes).length > 0) {
        await auditService.record(ctx, { action: 'update', entity: 'patient', entityId: id, patientId: id, summary: `Updated details of ${after.fullName} (${after.mrn})`, changes }, tx);
      }
    });
    return toProfile(await profileOrThrow(ctx, id));
  },

  // Replaces blood group, allergies, chronic conditions and past surgeries with the given lists.
  // Items left out are soft-deleted, so the history of what was recorded is kept.
  async updateMedicalHistory(ctx: AuthedContext, id: string, input: MedicalHistoryInput) {
    await prisma.$transaction(async (tx) => {
      const before = await profileOrThrow(ctx, id, tx);
      assertVersion('patient record', before, input.version);
      const stamp = { hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, patientId: id, createdBy: ctx.user.id, updatedBy: ctx.user.id };
      const now = new Date();

      // Allergies
      const keptAllergyIds = new Set(input.allergies.flatMap((a) => (a.id ? [a.id] : [])));
      for (const allergyId of keptAllergyIds) {
        if (!before.allergies.some((a) => a.id === allergyId)) throw businessRule('UNKNOWN_ITEM', 'An allergy in the list no longer exists. Reload the page and try again.');
      }
      for (const existing of before.allergies) {
        const wanted = input.allergies.find((a) => a.id === existing.id);
        if (!wanted) await repo.updateAllergy(existing.id, { deletedAt: now, updatedBy: ctx.user.id }, tx);
        else if (wanted.kind !== existing.kind || wanted.allergen !== existing.allergen || wanted.reaction !== existing.reaction || wanted.severity !== existing.severity) {
          await repo.updateAllergy(existing.id, { kind: wanted.kind, allergen: wanted.allergen, reaction: wanted.reaction, severity: wanted.severity, updatedBy: ctx.user.id }, tx);
        }
      }
      const newAllergies = input.allergies.filter((a) => !a.id);
      if (newAllergies.length > 0) {
        await repo.createAllergies(newAllergies.map(({ kind, allergen, reaction, severity }) => ({ ...stamp, kind, allergen, reaction, severity })), tx);
      }

      // Conditions and surgeries
      const groups = [
        { kind: 'CHRONIC_CONDITION' as const, items: input.conditions },
        { kind: 'PAST_SURGERY' as const, items: input.surgeries },
      ];
      for (const { kind, items: listed } of groups) {
        // Only conditions carry an ICD-10 code.
        const items = listed.map((i) => ({ ...i, icd10Code: kind === 'CHRONIC_CONDITION' ? i.icd10Code : null }));
        const existingOfKind = before.historyItems.filter((h) => h.kind === kind);
        for (const item of items) {
          if (item.id && !existingOfKind.some((h) => h.id === item.id)) {
            throw businessRule('UNKNOWN_ITEM', 'An item in the list no longer exists. Reload the page and try again.');
          }
        }
        for (const existing of existingOfKind) {
          const wanted = items.find((i) => i.id === existing.id);
          if (!wanted) await repo.updateHistoryItem(existing.id, { deletedAt: now, updatedBy: ctx.user.id }, tx);
          else if (wanted.description !== existing.description || wanted.icd10Code !== existing.icd10Code || wanted.year !== existing.year || wanted.notes !== existing.notes) {
            await repo.updateHistoryItem(
              existing.id,
              { description: wanted.description, icd10Code: wanted.icd10Code, year: wanted.year, notes: wanted.notes, updatedBy: ctx.user.id },
              tx,
            );
          }
        }
        const added = items.filter((i) => !i.id);
        if (added.length > 0) {
          await repo.createHistoryItems(added.map(({ description, icd10Code, year, notes }) => ({ ...stamp, kind, description, icd10Code, year, notes })), tx);
        }
      }

      await repo.update(id, { bloodGroup: input.bloodGroup, noKnownAllergies: input.noKnownAllergies, updatedBy: ctx.user.id }, tx, input.version);

      const list = (items: { description?: string; icd10Code?: string | null; allergen?: string; kind?: string; severity?: string }[]) =>
        items
          .map((i) =>
            i.allergen ? `${i.allergen} (${i.kind?.toLowerCase()}, ${i.severity?.toLowerCase()})` : `${i.description}${i.icd10Code ? ` [${i.icd10Code}]` : ''}`,
          )
          .sort();
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      const compare = (field: string, from: unknown, to: unknown) => {
        if (JSON.stringify(from) !== JSON.stringify(to)) changes[field] = { from, to };
      };
      compare('bloodGroup', before.bloodGroup, input.bloodGroup);
      compare('noKnownAllergies', before.noKnownAllergies, input.noKnownAllergies);
      compare('allergies', list(before.allergies), list(input.allergies));
      compare('conditions', list(before.historyItems.filter((h) => h.kind === 'CHRONIC_CONDITION')), list(input.conditions));
      compare('surgeries', list(before.historyItems.filter((h) => h.kind === 'PAST_SURGERY')), list(input.surgeries));
      if (Object.keys(changes).length > 0) {
        await auditService.record(ctx, { action: 'update', entity: 'patient_history', entityId: id, patientId: id, summary: `Updated medical history of ${before.fullName} (${before.mrn})`, changes }, tx);
      }
    });
    return toProfile(await profileOrThrow(ctx, id));
  },

  // ---- Vitals ----

  async listVitals(ctx: AuthedContext, patientId: string, query: { page: number; pageSize: number }) {
    const patient = await profileOrThrow(ctx, patientId);
    const { rows, total } = await repo.listVitals(patientId, query);
    const names = await usersService.names(ctx, rows.map((r) => r.createdBy));
    await auditService.record(ctx, { action: 'read', entity: 'vitals', entityId: patientId, patientId, summary: `Viewed vitals of ${patient.fullName} (${patient.mrn})` });
    return toPage(rows.map((r) => toVitals(r, patient.dateOfBirth, names)), total, query);
  },

  async recordVitals(ctx: AuthedContext, patientId: string, input: RecordVitalsInput) {
    const row = await prisma.$transaction(async (tx) => {
      const patient = await profileOrThrow(ctx, patientId, tx);
      const { recordedAt, ...readings } = input;
      const vitals = await repo.createVitals(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          patientId,
          recordedAt: recordedAt ?? new Date(),
          ...readings,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'vitals', entityId: vitals.id, patientId, summary: `Recorded vitals for ${patient.fullName} (${patient.mrn})` }, tx);
      return { vitals, dateOfBirth: patient.dateOfBirth };
    });
    return toVitals(row.vitals, row.dateOfBirth, new Map([[ctx.user.id, ctx.user.name]]));
  },

  // A wrong reading is never deleted: it is marked as entered in error and hidden from lists.
  async markVitalsEnteredInError(ctx: AuthedContext, patientId: string, vitalsId: string) {
    await prisma.$transaction(async (tx) => {
      const patient = await profileOrThrow(ctx, patientId, tx);
      const vitals = await repo.findVitals(patientId, vitalsId, tx);
      if (!vitals) throw notFound('Vitals reading');
      await repo.updateVitals(vitalsId, { deletedAt: new Date(), updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'delete', entity: 'vitals', entityId: vitalsId, patientId, summary: `Marked vitals for ${patient.fullName} as entered in error`, changes: { recordedAt: { from: vitals.recordedAt.toISOString(), to: null } } }, tx);
    });
  },

  // ---- Timeline ----

  // Everything that happened to the patient, newest first. Later modules (OPD, IPD, lab,
  // pharmacy) will add their events here.
  async timeline(ctx: AuthedContext, patientId: string) {
    const patient = await profileOrThrow(ctx, patientId);
    const { vitals, documents } = await repo.timelineSources(patientId, 50);
    const names = await usersService.names(ctx, [patient.createdBy, ...vitals.map((v) => v.createdBy), ...documents.map((d) => d.createdBy)]);
    const by = (id: string | null) => (id ? (names.get(id) ?? null) : null);

    const events = [
      { type: 'registered', at: patient.createdAt, title: `Registered as ${patient.mrn}`, detail: null as string | null, by: by(patient.createdBy) },
      ...vitals.map((v) => {
        const parts = [
          v.systolic !== null ? `BP ${v.systolic}/${v.diastolic}` : null,
          v.pulse !== null ? `Pulse ${v.pulse}` : null,
          v.temperatureC !== null ? `Temp ${v.temperatureC.toNumber()} °C` : null,
          v.spo2 !== null ? `SpO2 ${v.spo2}%` : null,
          v.weightKg !== null ? `Weight ${v.weightKg.toNumber()} kg` : null,
        ].filter(Boolean);
        return { type: 'vitals', at: v.recordedAt, title: 'Vitals recorded', detail: parts.join(' · ') || null, by: by(v.createdBy) };
      }),
      ...documents.map((d) => ({ type: 'document', at: d.createdAt, title: `Document added: ${d.title}`, detail: null, by: by(d.createdBy) })),
    ];
    events.sort((a, b) => b.at.getTime() - a.at.getTime());
    await auditService.record(ctx, { action: 'read', entity: 'patient', entityId: patientId, patientId, summary: `Viewed the timeline of ${patient.fullName} (${patient.mrn})` });
    return { data: events };
  },

  // ---- Duplicates and merging ----

  // Pairs of records that look like the same person, with why.
  async duplicates(ctx: AuthedContext, query: { page: number; pageSize: number }) {
    const pairs = await repo.findDuplicatePairs(ctx.user.hospitalId, query);
    const people = new Map((await repo.findSummaries(ctx.user.hospitalId, pairs.flatMap((p) => [p.a_id, p.b_id]))).map((r) => [r.id, toSummary(r)]));
    const data = pairs.flatMap((p) => {
      const a = people.get(p.a_id);
      const b = people.get(p.b_id);
      if (!a || !b) return [];
      const reasons = [
        ...(p.same_proof ? ['Same ID proof'] : []),
        ...(p.same_abha ? ['Same ABHA number'] : []),
        ...(p.same_phone ? ['Same phone number'] : []),
        ...(p.same_name ? ['Same name and similar age'] : []),
      ];
      return [{ a, b, reasons }];
    });
    await auditService.record(ctx, { action: 'read', entity: 'patient_duplicates', summary: `Viewed possible duplicate patients (page ${query.page})` });
    // The pair list has no cheap exact total; report what is known so the table can page forward.
    return { data, meta: { page: query.page, pageSize: query.pageSize, total: (query.page - 1) * query.pageSize + data.length + (data.length === query.pageSize ? 1 : 0) } };
  },

  // Merges a duplicate into the record that is kept. Nothing is deleted: the merged record keeps
  // its MRN and history in the audit log, points at the kept record, and drops out of search.
  // Every module moves its own rows through the PatientsMerged event, in this transaction.
  async merge(ctx: AuthedContext, input: MergePatientsInput) {
    await prisma.$transaction(async (tx) => {
      const keep = await repo.findPatient(ctx.user.hospitalId, input.keepPatientId, tx);
      const drop = await repo.findPatient(ctx.user.hospitalId, input.mergePatientId, tx);
      if (!keep) throw notFound('Patient to keep');
      if (!drop) throw notFound('Patient to merge');
      assertVersion('patient record', keep, input.keepVersion);
      assertVersion('patient record', drop, input.mergeVersion);
      if (input.confirmMrn.trim().toUpperCase() !== drop.mrn.toUpperCase()) {
        throw businessRule('MRN_MISMATCH', `Type ${drop.mrn} to confirm which record is merged away.`);
      }

      // Allergies: move those the kept record does not already have, soft-delete the rest.
      const keptAllergens = new Set((await repo.allergiesOf(keep.id, tx)).map((a) => a.allergen.toLowerCase()));
      for (const allergy of await repo.allergiesOf(drop.id, tx)) {
        if (keptAllergens.has(allergy.allergen.toLowerCase())) await repo.updateAllergy(allergy.id, { deletedAt: new Date(), updatedBy: ctx.user.id }, tx);
        else await repo.moveAllergy(allergy.id, keep.id, tx);
      }
      await repo.repointRecords(drop.id, keep.id, tx);

      // Fill gaps on the kept record from the merged one; never overwrite what is there.
      const fill = <K extends keyof typeof drop>(key: K) => (keep[key] === null && drop[key] !== null ? { [key]: drop[key] } : {});
      await repo.update(
        keep.id,
        {
          ...fill('email'),
          ...fill('alternatePhone'),
          ...fill('addressLine1'),
          ...fill('city'),
          ...fill('state'),
          ...fill('postalCode'),
          ...fill('bloodGroup'),
          ...fill('abhaNumber'),
          ...fill('abhaAddress'),
          ...fill('photoKey'),
          ...fill('insurerName'),
          ...fill('insurancePolicyNumber'),
          ...(keep.idProofHash === null && drop.idProofHash !== null
            ? { idProofType: drop.idProofType, idProofNumberEncrypted: drop.idProofNumberEncrypted, idProofLast4: drop.idProofLast4, idProofHash: drop.idProofHash }
            : {}),
          updatedBy: ctx.user.id,
        },
        tx,
        input.keepVersion,
      );
      await repo.update(
        drop.id,
        { mergedIntoId: keep.id, mergedAt: new Date(), mergeReason: input.reason, deletedAt: new Date(), updatedBy: ctx.user.id },
        tx,
        input.mergeVersion,
      );

      await publish(ctx, { name: 'PatientsMerged', keptPatientId: keep.id, mergedPatientId: drop.id, hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId }, tx);

      const summary = `Merged ${drop.fullName} (${drop.mrn}) into ${keep.fullName} (${keep.mrn}): ${input.reason}`;
      await auditService.record(ctx, { action: 'update', entity: 'patient', entityId: keep.id, patientId: keep.id, summary, changes: { mergedFrom: { from: null, to: drop.mrn } } }, tx);
      await auditService.record(ctx, { action: 'delete', entity: 'patient', entityId: drop.id, patientId: drop.id, summary, changes: { mergedInto: { from: null, to: keep.mrn } } }, tx);
    });
    return toProfile(await profileOrThrow(ctx, input.keepPatientId));
  },

  // ---- Photo ----

  async photoKey(ctx: AuthedContext, id: string) {
    const row = await repo.findPatient(ctx.user.hospitalId, id);
    if (!row) return notFoundOrMerged(ctx, id);
    return { key: row.photoKey, fullName: row.fullName, mrn: row.mrn };
  },

  async setPhotoKey(ctx: AuthedContext, id: string, key: string) {
    await prisma.$transaction(async (tx) => {
      const row = await repo.findPatient(ctx.user.hospitalId, id, tx);
      if (!row) throw notFound('Patient');
      await repo.update(id, { photoKey: key, updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'update', entity: 'patient', entityId: id, patientId: id, summary: `${row.photoKey ? 'Changed' : 'Added'} the photo of ${row.fullName} (${row.mrn})` }, tx);
    });
  },
};
