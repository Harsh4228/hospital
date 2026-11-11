import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { ipdService } from './ipd.service.ts';
import {
  createIpdAdmissionSchema,
  createIpdDischargeSummarySchema,
  createIpdMedicationOrderSchema,
  createIpdNoteSchema,
  dischargeIpdAdmissionSchema,
  doseParams,
  finaliseIpdBillSchema,
  idParams,
  listAdmissionsQuery,
  markIpdDoseErrorSchema,
  markIpdNoteErrorSchema,
  noteParams,
  orderParams,
  recordIpdMedicationDoseSchema,
  stopIpdMedicationOrderSchema,
  transferIpdBedSchema,
} from './ipd.schemas.ts';

export const ipdController = {
  listAdmissions: validate({ query: listAdmissionsQuery }, async (req, res) => {
    res.json(await ipdService.listAdmissions(authed(req.ctx), req.valid.query));
  }),

  admit: validate({ body: createIpdAdmissionSchema }, async (req, res) => {
    res.status(201).json(await ipdService.admit(authed(req.ctx), req.valid.body));
  }),

  getAdmission: validate({ params: idParams }, async (req, res) => {
    res.json(await ipdService.getAdmission(authed(req.ctx), req.valid.params.id));
  }),

  transferBed: validate({ params: idParams, body: transferIpdBedSchema }, async (req, res) => {
    res.json(await ipdService.transferBed(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  listNotes: validate({ params: idParams }, async (req, res) => {
    res.json(await ipdService.listNotes(authed(req.ctx), req.valid.params.id));
  }),

  addNote: validate({ params: idParams, body: createIpdNoteSchema }, async (req, res) => {
    res.status(201).json(await ipdService.addNote(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  markNoteError: validate({ params: noteParams, body: markIpdNoteErrorSchema }, async (req, res) => {
    res.json(await ipdService.markNoteError(authed(req.ctx), req.valid.params.id, req.valid.params.noteId, req.valid.body));
  }),

  listMedications: validate({ params: idParams }, async (req, res) => {
    res.json(await ipdService.listMedications(authed(req.ctx), req.valid.params.id));
  }),

  orderMedication: validate({ params: idParams, body: createIpdMedicationOrderSchema }, async (req, res) => {
    res.status(201).json(await ipdService.orderMedication(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  stopMedicationOrder: validate({ params: orderParams, body: stopIpdMedicationOrderSchema }, async (req, res) => {
    res.json(await ipdService.stopMedicationOrder(authed(req.ctx), req.valid.params.id, req.valid.params.orderId, req.valid.body));
  }),

  recordMedicationDose: validate({ params: orderParams, body: recordIpdMedicationDoseSchema }, async (req, res) => {
    res.status(201).json(await ipdService.recordMedicationDose(authed(req.ctx), req.valid.params.id, req.valid.params.orderId, req.valid.body));
  }),

  markDoseError: validate({ params: doseParams, body: markIpdDoseErrorSchema }, async (req, res) => {
    const { id, orderId, doseId } = req.valid.params;
    res.json(await ipdService.markDoseError(authed(req.ctx), id, orderId, doseId, req.valid.body));
  }),

  getRunningBill: validate({ params: idParams }, async (req, res) => {
    res.json(await ipdService.getRunningBill(authed(req.ctx), req.valid.params.id));
  }),

  finaliseBill: validate({ params: idParams, body: finaliseIpdBillSchema }, async (req, res) => {
    res.json(await ipdService.finaliseBill(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  saveDischargeSummary: validate({ params: idParams, body: createIpdDischargeSummarySchema }, async (req, res) => {
    res.status(201).json(await ipdService.saveDischargeSummary(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  discharge: validate({ params: idParams, body: dischargeIpdAdmissionSchema }, async (req, res) => {
    res.json(await ipdService.discharge(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),
};
