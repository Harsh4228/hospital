import { auditService, diffChanges } from '../../audit/index.ts';
import { AppError, businessRule, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { PatientVitals } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { idProofColumns, idProofHash } from './id-proof.ts';
import { flagVitals } from './vitals-flags.ts';
import { patientsRepository as repo, type PatientProfileRow } from './patients.repository.ts';
import type {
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
] as const;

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

function toSummary(row: { id: string; mrn: string; fullName: string; gender: string; dateOfBirth: Date; dobIsEstimated: boolean; phone: string; city: string | null; createdAt: Date }) {
  return { ...row, dateOfBirth: isoDate(row.dateOfBirth) };
}

async function profileOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findProfile(ctx.user.hospitalId, id, db);
  if (!row) throw notFound('Patient');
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
    return { id: row.id, mrn: row.mrn, fullName: row.fullName, firstName: row.firstName, gender: row.gender, phone: row.phone, dateOfBirth: isoDate(row.dateOfBirth) };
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
        phone: input.phone,
        fullName,
        birthYear: birth.dateOfBirth.getUTCFullYear(),
      });
      if (matches.length > 0) {
        const candidates = matches.map(({ idProofHash: hash, ...m }) => ({
          ...toSummary(m),
          reasons: [
            ...(proofHash && hash === proofHash ? ['Same ID proof'] : []),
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
};
