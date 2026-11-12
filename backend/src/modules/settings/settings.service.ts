import { randomUUID } from 'node:crypto';
import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { env } from '../../config/env.ts';
import { prisma, type Db } from '../../database/client.ts';
import {
  formatId,
  ID_SEQUENCES,
  INVOICE_ID_MAX_LENGTH,
  isIdSequenceKey,
  isInvoiceSequence,
  periodsAt,
  upcomingValue,
  type IdSequenceKey,
} from './id-formats.ts';
import { settingsRepository as repo } from './settings.repository.ts';
import type {
  CreateDepartmentInput,
  CreateServiceInput,
  CreateTaxInput,
  ListDepartmentsQuery,
  ListServicesQuery,
  ListTaxesQuery,
  UpdateDepartmentInput,
  UpdateHospitalInput,
  UpdateIdFormatInput,
  UpdateServiceInput,
  UpdateTaxInput,
} from './settings.schemas.ts';

const HOSPITAL_FIELDS = [
  'name', 'legalName', 'logoUrl', 'addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country',
  'phone', 'email', 'website', 'taxNumber', 'registrationNumber', 'hfrId', 'timezone', 'currency', 'sessionIdleMinutes',
] as const;
const DEPARTMENT_FIELDS = ['code', 'name', 'kind', 'isActive'] as const;
const TAX_FIELDS = ['name', 'rateBasisPoints', 'isActive'] as const;
const SERVICE_FIELDS = ['code', 'name', 'category', 'hsnSac', 'departmentId', 'priceMinor', 'taxId', 'isActive'] as const;
const ID_FORMAT_FIELDS = ['prefix', 'includeYear', 'padding', 'resetRule', 'nextValue'] as const;
// Fixed once the first number is issued, so every printed ID of a kind looks the same.
const LOCKED_ONCE_USED = ['prefix', 'padding', 'includeYear'] as const;

// The logo heads every print and the public website: a small PNG or JPEG is plenty.
export const LOGO_MAX_BYTES = 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg'];
// Served by GET /public/hospital/logo/:file. The name is a random UUID, so the URL says nothing
// about the hospital and cannot be guessed from another logo's.
const LOGO_URL_PREFIX = '/api/v1/public/hospital/logo/';
const logoKey = (file: string) => `hospital-logos/${file}`;

export interface UploadedLogo {
  buffer: Buffer;
  size: number;
}

function stamp(ctx: AuthedContext) {
  return { hospitalId: ctx.user.hospitalId, createdBy: ctx.user.id, updatedBy: ctx.user.id };
}

function activityAction(before: { isActive: boolean }, after: { isActive: boolean }) {
  if (before.isActive === after.isActive) return 'update' as const;
  return after.isActive ? ('reactivate' as const) : ('deactivate' as const);
}

async function hospitalOrThrow(ctx: AuthedContext, db: Db = prisma) {
  const hospital = await repo.findHospital(ctx.user.hospitalId, db);
  if (!hospital) throw notFound('Hospital');
  return hospital;
}

async function assertDepartmentInBranch(ctx: AuthedContext, departmentId: string | null | undefined, db: Db) {
  if (!departmentId) return;
  const department = await repo.findDepartment(ctx.user.branchId, departmentId, db);
  if (!department) throw businessRule('INVALID_DEPARTMENT', 'Choose a department from this branch.');
}

async function assertActiveTax(ctx: AuthedContext, taxId: string | null | undefined, db: Db) {
  if (!taxId) return;
  const tax = await repo.findTax(ctx.user.hospitalId, taxId, db);
  if (!tax || !tax.isActive) throw businessRule('INVALID_TAX', 'Choose an active tax.');
}

export const settingsService = {
  // ---- Hospital profile ----

  async getHospital(ctx: AuthedContext) {
    const hospital = await hospitalOrThrow(ctx);
    const branch = await repo.findBranch(ctx.user.branchId);
    return { ...hospital, branch: branch ? { id: branch.id, code: branch.code, name: branch.name } : null };
  },

  async updateHospital(ctx: AuthedContext, input: UpdateHospitalInput) {
    return prisma.$transaction(async (tx) => {
      const before = await hospitalOrThrow(ctx, tx);
      const { version, ...fields } = input;
      assertVersion('hospital profile', before, version);
      const after = await repo.updateHospital(before.id, { ...fields, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, HOSPITAL_FIELDS);
      if (changes) {
        await auditService.record(ctx, { action: 'update', entity: 'hospital', entityId: after.id, summary: 'Updated hospital profile', changes }, tx);
      }
      return after;
    });
  },

  // Checks the file by its first bytes, stores it, then points the profile at it. The file is
  // written before the record, so a failed save leaves only an unused file behind.
  async uploadLogo(ctx: AuthedContext, file: UploadedLogo | undefined) {
    if (!file || file.size === 0) throw businessRule('FILE_REQUIRED', 'Choose a logo file to upload.');
    if (file.size > LOGO_MAX_BYTES) throw businessRule('FILE_TOO_LARGE', 'The logo is larger than 1 MB. Upload a smaller PNG or JPEG.');
    const type = detectFileType(file.buffer);
    if (!type || !LOGO_TYPES.includes(type.mimeType)) throw businessRule('UNSUPPORTED_FILE_TYPE', 'Upload the logo as a PNG or JPEG image.');

    const fileName = `${randomUUID()}.${type.extension}`;
    await fileStorage.put(logoKey(fileName), file.buffer, type.mimeType);
    return this.setLogo(ctx, `${LOGO_URL_PREFIX}${fileName}`, 'Uploaded hospital logo');
  },

  async removeLogo(ctx: AuthedContext) {
    return this.setLogo(ctx, null, 'Removed hospital logo');
  },

  async setLogo(ctx: AuthedContext, logoUrl: string | null, summary: string) {
    return prisma.$transaction(async (tx) => {
      const before = await hospitalOrThrow(ctx, tx);
      const after = await repo.updateHospital(before.id, { logoUrl, updatedBy: ctx.user.id }, tx);
      const changes = diffChanges(before, after, ['logoUrl']);
      if (changes) await auditService.record(ctx, { action: 'update', entity: 'hospital', entityId: after.id, summary, changes }, tx);
      return after;
    });
  },

  // Public: the logo file a hospital uses now. Anything else is "not found".
  async openLogo(file: string) {
    const inUse = await repo.findHospitalByLogoUrl(`${LOGO_URL_PREFIX}${file}`);
    if (!inUse) throw notFound('Logo');
    const stream = await fileStorage.read(logoKey(file));
    if (!stream) throw notFound('Logo');
    return { stream, mimeType: file.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  },

  // What other modules need about the hospital (prints, session rules, local time).
  // No login and no context: only public facts, so nothing to audit.
  async getPublicHospital() {
    const hospital = await repo.findPublicHospital(env.PUBLIC_HOSPITAL_ID);
    if (!hospital) throw notFound('Hospital');
    return hospital;
  },

  async getHospitalSummary(hospitalId: string) {
    const hospital = await repo.findHospital(hospitalId);
    if (!hospital) throw notFound('Hospital');
    const { id, name, timezone, currency, sessionIdleMinutes, country } = hospital;
    return { id, name, timezone, currency, sessionIdleMinutes, country };
  },

  // ---- Departments ----

  async listDepartments(ctx: AuthedContext, query: ListDepartmentsQuery) {
    const { rows, total } = await repo.listDepartments(ctx.user.branchId, query);
    return toPage(rows, total, query);
  },

  async createDepartment(ctx: AuthedContext, input: CreateDepartmentInput) {
    return prisma.$transaction(async (tx) => {
      const department = await repo.createDepartment({ ...input, ...stamp(ctx), branchId: ctx.user.branchId }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'department', entityId: department.id, summary: `Created department ${department.name}` }, tx);
      return department;
    });
  },

  async updateDepartment(ctx: AuthedContext, id: string, input: UpdateDepartmentInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findDepartment(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Department');
      const { version, ...fields } = input;
      assertVersion('department', before, version);
      const after = await repo.updateDepartment(id, { ...fields, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, DEPARTMENT_FIELDS);
      if (changes) {
        await auditService.record(ctx, { action: activityAction(before, after), entity: 'department', entityId: id, summary: `Updated department ${after.name}`, changes }, tx);
      }
      return after;
    });
  },

  // For other modules: a department of the user's branch, or null.
  async getDepartment(ctx: AuthedContext, id: string) {
    return repo.findDepartment(ctx.user.branchId, id);
  },

  // For other modules: department names by id, to show next to their own records.
  async departmentNames(ctx: AuthedContext, ids: string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map<string, string>();
    const rows = await repo.findDepartmentsByIds(ctx.user.branchId, unique);
    return new Map(rows.map((d) => [d.id, d.name]));
  },

  // For reports: service id -> its department id (or null).
  async serviceDepartments(ctx: AuthedContext, ids: string[]) {
    const unique = [...new Set(ids)];
    const rows = unique.length > 0 ? await repo.findServices(ctx.user.branchId, unique) : [];
    return new Map(rows.map((s) => [s.id, s.departmentId]));
  },

  // ---- Taxes ----

  async listTaxes(ctx: AuthedContext, query: ListTaxesQuery) {
    return { data: await repo.listTaxes(ctx.user.hospitalId, query) };
  },

  async createTax(ctx: AuthedContext, input: CreateTaxInput) {
    return prisma.$transaction(async (tx) => {
      const tax = await repo.createTax({ ...input, ...stamp(ctx) }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'tax', entityId: tax.id, summary: `Created tax ${tax.name}` }, tx);
      return tax;
    });
  },

  async updateTax(ctx: AuthedContext, id: string, input: UpdateTaxInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findTax(ctx.user.hospitalId, id, tx);
      if (!before) throw notFound('Tax');
      const { version, ...fields } = input;
      assertVersion('tax', before, version);
      const after = await repo.updateTax(id, { ...fields, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, TAX_FIELDS);
      if (changes) {
        await auditService.record(ctx, { action: activityAction(before, after), entity: 'tax', entityId: id, summary: `Updated tax ${after.name}`, changes }, tx);
      }
      return after;
    });
  },

  // ---- Services (charge master) ----

  async listServices(ctx: AuthedContext, query: ListServicesQuery) {
    const { rows, total } = await repo.listServices(ctx.user.branchId, query);
    return toPage(rows, total, query);
  },

  async getService(ctx: AuthedContext, id: string) {
    const service = await repo.findService(ctx.user.branchId, id);
    if (!service) throw notFound('Service');
    return service;
  },

  // For billing: the services with their current price and tax, id -> service. Bills copy these
  // values, so a later price change only affects new bills.
  async pricedServices(ctx: AuthedContext, ids: string[], db: Db = prisma) {
    const rows = ids.length > 0 ? await repo.findServices(ctx.user.branchId, [...new Set(ids)], db) : [];
    return new Map(
      rows.map((s) => [
        s.id,
        { id: s.id, code: s.code, name: s.name, category: s.category, hsnSac: s.hsnSac, isActive: s.isActive, priceMinor: s.priceMinor, tax: s.tax && s.tax.rateBasisPoints > 0 ? { name: s.tax.name, rateBasisPoints: s.tax.rateBasisPoints } : null },
      ]),
    );
  },

  async createService(ctx: AuthedContext, input: CreateServiceInput) {
    return prisma.$transaction(async (tx) => {
      await assertDepartmentInBranch(ctx, input.departmentId, tx);
      await assertActiveTax(ctx, input.taxId, tx);
      const service = await repo.createService({ ...input, ...stamp(ctx), branchId: ctx.user.branchId }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'service', entityId: service.id, summary: `Created service ${service.name}` }, tx);
      return service;
    });
  },

  async updateService(ctx: AuthedContext, id: string, input: UpdateServiceInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findService(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Service');
      const { version, ...fields } = input;
      assertVersion('service', before, version);
      await assertDepartmentInBranch(ctx, input.departmentId, tx);
      if (input.taxId !== undefined && input.taxId !== before.taxId) await assertActiveTax(ctx, input.taxId, tx);
      const after = await repo.updateService(id, { ...fields, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, SERVICE_FIELDS);
      if (changes) {
        await auditService.record(ctx, { action: activityAction(before, after), entity: 'service', entityId: id, summary: `Updated service ${after.name}`, changes }, tx);
      }
      return after;
    });
  },

  // ---- ID formats ----

  async listIdFormats(ctx: AuthedContext) {
    const hospital = await hospitalOrThrow(ctx);
    const periods = periodsAt(hospital.timezone);
    const rows = await repo.listIdSequences(ctx.user.branchId);
    return {
      data: rows.map((row) => ({
        ...row,
        nextId: formatId(row, upcomingValue(row, periods), periods),
        locked: row.lastIssuedAt !== null,
        invoice: isIdSequenceKey(row.key) && isInvoiceSequence(row.key),
      })),
    };
  },

  async updateIdFormat(ctx: AuthedContext, key: string, input: UpdateIdFormatInput) {
    if (!isIdSequenceKey(key)) throw notFound('ID format');
    return prisma.$transaction(async (tx) => {
      const before = await repo.findIdSequence(ctx.user.branchId, key, tx);
      if (!before) throw notFound('ID format');
      const { version, ...fields } = input;
      assertVersion('ID format', before, version);
      if (input.nextValue !== undefined && input.nextValue < before.nextValue) {
        throw businessRule('ID_NUMBER_BACKWARDS', `The next number cannot go below ${before.nextValue}, or IDs already issued would repeat.`);
      }
      const after = { ...before, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) };
      if (before.lastIssuedAt) {
        const changed = LOCKED_ONCE_USED.filter((field) => after[field] !== before[field]);
        if (changed.length > 0) {
          throw businessRule('ID_FORMAT_LOCKED', 'IDs of this kind have already been issued, so the prefix, digits and year cannot change.', { fields: changed });
        }
      }
      if (key === 'patient_mrn' && after.resetRule !== 'NEVER') {
        throw businessRule('MRN_NEVER_RESETS', 'A patient keeps one MRN for life, so MRN numbering never restarts.');
      }
      if (after.resetRule !== 'NEVER' && !after.includeYear) {
        throw businessRule('ID_WOULD_REPEAT', 'Numbering that restarts must include the year, or the same ID would be issued twice.');
      }
      if (isInvoiceSequence(key)) {
        const hospital = await hospitalOrThrow(ctx, tx);
        const sample = formatId(after, Math.max(after.nextValue, 10 ** (after.padding - 1)), periodsAt(hospital.timezone));
        if (sample.length > INVOICE_ID_MAX_LENGTH) {
          throw businessRule('ID_TOO_LONG', `GST invoice numbers can have at most ${INVOICE_ID_MAX_LENGTH} characters; ${sample} has ${sample.length}. Use a shorter prefix or fewer digits.`);
        }
      }
      const saved = await repo.updateIdSequence(before.id, { ...fields, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, saved, ID_FORMAT_FIELDS);
      if (changes) {
        await auditService.record(ctx, { action: 'update', entity: 'id_format', entityId: key, summary: `Updated ${ID_SEQUENCES[key].label} format`, changes }, tx);
      }
      return saved;
    });
  },

  // For other modules: the next human-readable ID, e.g. MRN-2026-000124.
  // Call it inside the same transaction that saves the record, so a rolled-back save does not
  // burn a number.
  async nextId(ctx: AuthedContext, key: IdSequenceKey, db: Db) {
    const hospital = await hospitalOrThrow(ctx, db);
    const periods = periodsAt(hospital.timezone);
    const row = await repo.takeNextValue(ctx.user.branchId, key, periods, db);
    if (!row) throw businessRule('ID_FORMAT_MISSING', `No ID format is set up for ${ID_SEQUENCES[key].label}. Ask an admin to add it in Settings.`);
    return formatId({ prefix: row.prefix, includeYear: row.include_year, padding: row.padding, resetRule: row.reset_rule }, Number(row.value), periods);
  },
};
