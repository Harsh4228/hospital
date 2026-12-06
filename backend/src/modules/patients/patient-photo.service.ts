import { randomUUID } from 'node:crypto';
import { auditService } from '../../audit/index.ts';
import { businessRule } from '../../common/errors.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { patientsService } from './patients.service.ts';
import type { UploadedFile } from './patient-documents.service.ts';

// Photos are JPEG or PNG, at most 2 MB: a webcam frame or a phone picture, not a scan.
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export const patientPhotoService = {
  async upload(ctx: AuthedContext, patientId: string, file: UploadedFile | undefined) {
    if (!file || file.size === 0) throw businessRule('FILE_REQUIRED', 'Take or choose a photo.');
    if (file.size > MAX_PHOTO_BYTES) throw businessRule('FILE_TOO_LARGE', 'The photo is larger than 2 MB. Take it again at a lower resolution.');
    const type = detectFileType(file.buffer);
    if (!type || type.mimeType === 'application/pdf') throw businessRule('UNSUPPORTED_FILE_TYPE', 'Use a JPEG or PNG photo.');
    await patientsService.photoKey(ctx, patientId);
    const key = `patients/${patientId}/photo-${randomUUID()}.${type.extension}`;
    await fileStorage.put(key, file.buffer, type.mimeType);
    await patientsService.setPhotoKey(ctx, patientId, key);
  },

  // Viewing the photo is a read of the patient record.
  async open(ctx: AuthedContext, patientId: string) {
    const { key, fullName, mrn } = await patientsService.photoKey(ctx, patientId);
    if (!key) throw businessRule('NO_PHOTO', 'This patient has no photo yet.');
    const stream = await fileStorage.read(key);
    if (!stream) throw businessRule('FILE_MISSING', 'The photo file cannot be found. Ask IT to restore it from backup.');
    await auditService.record(ctx, { action: 'read', entity: 'patient_photo', entityId: patientId, patientId, summary: `Viewed the photo of ${fullName} (${mrn})` });
    return { stream, mimeType: key.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  },
};
