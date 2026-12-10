import { randomUUID } from 'node:crypto';
import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { HrCredential } from '../../database/generated/client.ts';
import { staffService } from '../staff/index.ts';
import { addDays, dayDate, isoDay, scope, stamp, staffNameOrThrow, timezone, type UploadedFile } from './hr.shared.ts';
import { hrRepository as repo } from './hr.repository.ts';
import { EXPIRY_WARNING_DAYS, type CreateCredentialInput, type ListCredentialsQuery, type UpdateCredentialInput } from './hr.schemas.ts';

function credentialStatus(c: HrCredential, today: string) {
  if (!c.expiresOn) return 'NO_EXPIRY' as const;
  const exp = isoDay(c.expiresOn);
  if (exp < today) return 'EXPIRED' as const;
  if (exp <= addDays(today, EXPIRY_WARNING_DAYS)) return 'EXPIRING' as const;
  return 'VALID' as const;
}

function toCredential(c: HrCredential, staffName: string | null, today: string) {
  return {
    id: c.id,
    staff: { id: c.staffId, name: staffName },
    kind: c.kind,
    number: c.number,
    authority: c.authority,
    issuedOn: c.issuedOn ? isoDay(c.issuedOn) : null,
    expiresOn: c.expiresOn ? isoDay(c.expiresOn) : null,
    status: credentialStatus(c, today),
    document: c.documentKey ? { fileName: c.documentName, mimeType: c.documentMimeType, sizeBytes: c.documentSize } : null,
    version: c.version,
  };
}

async function credentialOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findCredential(ctx.user.branchId, id, db);
  if (!row) throw notFound('Credential');
  return row;
}

export const credentialsService = {
  // ---- Credentials -----------------------------------------------------------------------------

  async listCredentials(ctx: AuthedContext, query: ListCredentialsQuery) {
    const today = todayIn(await timezone(ctx));
    const { rows, total } = await repo.listCredentials(ctx.user.branchId, query, query.expiring ? dayDate(addDays(today, EXPIRY_WARNING_DAYS)) : null);
    const names = await staffService.names(ctx, rows.map((r) => r.staffId));
    return toPage(rows.map((r) => toCredential(r, names.get(r.staffId) ?? null, today)), total, query);
  },

  async createCredential(ctx: AuthedContext, input: CreateCredentialInput) {
    const name = await staffNameOrThrow(ctx, input.staffId);
    if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) throw businessRule('INVALID_DATE', 'The expiry is before the issue date.');
    const today = todayIn(await timezone(ctx));
    return prisma.$transaction(async (tx) => {
      const row = await repo.createCredential(
        { ...scope(ctx), ...stamp(ctx), ...input, issuedOn: input.issuedOn ? dayDate(input.issuedOn) : null, expiresOn: input.expiresOn ? dayDate(input.expiresOn) : null },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'hr_credential', entityId: row.id, summary: `Added ${row.kind} for ${name}` }, tx);
      return toCredential(row, name, today);
    });
  },

  async updateCredential(ctx: AuthedContext, id: string, input: UpdateCredentialInput) {
    if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) throw businessRule('INVALID_DATE', 'The expiry is before the issue date.');
    const today = todayIn(await timezone(ctx));
    return prisma.$transaction(async (tx) => {
      const before = await credentialOrThrow(ctx, id, tx);
      assertVersion('credential', before, input.version);
      const { version, ...data } = input;
      const after = await repo.updateCredential(
        id,
        { ...data, issuedOn: data.issuedOn ? dayDate(data.issuedOn) : null, expiresOn: data.expiresOn ? dayDate(data.expiresOn) : null, updatedBy: ctx.user.id },
        version,
        tx,
      );
      const changes = diffChanges(before, after, ['kind', 'number', 'authority', 'issuedOn', 'expiresOn'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'hr_credential', entityId: id, summary: `Updated ${after.kind}`, changes }, tx);
      const name = (await staffService.names(ctx, [after.staffId])).get(after.staffId) ?? null;
      return toCredential(after, name, today);
    });
  },

  async uploadCredentialDocument(ctx: AuthedContext, id: string, file: UploadedFile | undefined) {
    if (!file || file.size === 0) throw businessRule('FILE_REQUIRED', 'Choose a file to upload.');
    const type = detectFileType(file.buffer);
    if (!type) throw businessRule('UNSUPPORTED_FILE_TYPE', 'Upload a PDF, JPEG or PNG file.');
    const existing = await credentialOrThrow(ctx, id);
    // The file is written first; a failed save leaves only an unreferenced file behind.
    const key = `hr/credentials/${existing.staffId}/${randomUUID()}.${type.extension}`;
    await fileStorage.put(key, file.buffer, type.mimeType);
    const today = todayIn(await timezone(ctx));
    const fileName = `${file.originalname.replace(/\.[^.]*$/, '').replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'credential'}.${type.extension}`;
    return prisma.$transaction(async (tx) => {
      const after = await repo.updateCredential(id, { documentKey: key, documentName: fileName, documentMimeType: type.mimeType, documentSize: file.size, updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_credential', entityId: id, summary: `Uploaded the document for ${after.kind}` }, tx);
      const name = (await staffService.names(ctx, [after.staffId])).get(after.staffId) ?? null;
      return toCredential(after, name, today);
    });
  },

  async openCredentialDocument(ctx: AuthedContext, id: string) {
    const row = await credentialOrThrow(ctx, id);
    if (!row.documentKey) throw notFound('Credential document');
    const stream = await fileStorage.read(row.documentKey);
    if (!stream) throw notFound('Credential document');
    return { stream, mimeType: row.documentMimeType ?? 'application/octet-stream', fileName: row.documentName ?? 'credential', sizeBytes: row.documentSize ?? 0 };
  },
};
