import { randomUUID } from 'node:crypto';
import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsRepository as repo } from './patients.repository.ts';
import type { UploadDocumentInput } from './patients.schemas.ts';

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

async function patientOrThrow(ctx: AuthedContext, patientId: string) {
  const patient = await repo.findPatient(ctx.user.hospitalId, patientId);
  if (!patient) throw notFound('Patient');
  return patient;
}

// Keeps a readable name for downloads, without path parts or characters that break headers.
function safeFileName(name: string, extension: string) {
  const base = name.replace(/\.[^.]*$/, '').replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'document';
  return `${base}.${extension}`;
}

export const patientDocumentsService = {
  async list(ctx: AuthedContext, patientId: string) {
    const patient = await patientOrThrow(ctx, patientId);
    const rows = await repo.listDocuments(patientId);
    const names = await usersService.names(ctx, rows.map((r) => r.createdBy));
    await auditService.record(ctx, { action: 'read', entity: 'patient_document', entityId: patientId, patientId, summary: `Viewed the documents of ${patient.fullName} (${patient.mrn})` });
    return {
      data: rows.map(({ storageKey: _, hospitalId: __, branchId: ___, ...doc }) => ({
        ...doc,
        uploadedBy: doc.createdBy ? { id: doc.createdBy, name: names.get(doc.createdBy) ?? null } : null,
      })),
    };
  },

  async upload(ctx: AuthedContext, patientId: string, input: UploadDocumentInput, file: UploadedFile | undefined) {
    if (!file || file.size === 0) throw businessRule('FILE_REQUIRED', 'Choose a file to upload.');
    const type = detectFileType(file.buffer);
    if (!type) throw businessRule('UNSUPPORTED_FILE_TYPE', 'Upload a PDF, JPEG or PNG file.');
    const patient = await patientOrThrow(ctx, patientId);

    // The file is written first; if saving the record then fails, an unreferenced file is left
    // behind, which is harmless. The reverse would leave a record pointing at nothing.
    const storageKey = `patients/${patientId}/${randomUUID()}.${type.extension}`;
    await fileStorage.put(storageKey, file.buffer, type.mimeType);

    const document = await prisma.$transaction(async (tx) => {
      const doc = await repo.createDocument(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          patientId,
          kind: input.kind,
          title: input.title,
          fileName: safeFileName(file.originalname, type.extension),
          mimeType: type.mimeType,
          sizeBytes: file.size,
          storageKey,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'patient_document', entityId: doc.id, patientId, summary: `Uploaded "${doc.title}" for ${patient.fullName} (${patient.mrn})` }, tx);
      return doc;
    });
    const { storageKey: _, hospitalId: __, branchId: ___, ...rest } = document;
    return { ...rest, uploadedBy: { id: ctx.user.id, name: ctx.user.name } };
  },

  // Opening a document is a read of the patient record, so it is audited.
  async open(ctx: AuthedContext, patientId: string, documentId: string) {
    const patient = await patientOrThrow(ctx, patientId);
    const doc = await repo.findDocument(patientId, documentId);
    if (!doc) throw notFound('Document');
    const stream = await fileStorage.read(doc.storageKey);
    if (!stream) throw businessRule('FILE_MISSING', 'The file for this document cannot be found. Ask IT to restore it from backup.');
    await auditService.record(ctx, { action: 'read', entity: 'patient_document', entityId: doc.id, patientId, summary: `Opened "${doc.title}" of ${patient.fullName} (${patient.mrn})` });
    return { stream, mimeType: doc.mimeType, fileName: doc.fileName, sizeBytes: doc.sizeBytes };
  },

  // Hides a document uploaded by mistake. The file and the record are kept.
  async remove(ctx: AuthedContext, patientId: string, documentId: string) {
    const patient = await patientOrThrow(ctx, patientId);
    await prisma.$transaction(async (tx) => {
      const doc = await repo.findDocument(patientId, documentId, tx);
      if (!doc) throw notFound('Document');
      await repo.updateDocument(documentId, { deletedAt: new Date(), updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'delete', entity: 'patient_document', entityId: documentId, patientId, summary: `Removed "${doc.title}" from ${patient.fullName} (${patient.mrn})` }, tx);
    });
  },
};
