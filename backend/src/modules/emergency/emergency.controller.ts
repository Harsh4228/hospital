import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { emergencyService } from './emergency.service.ts';
import {
  admitEmergencyCaseSchema,
  completeEmergencyDetailsSchema,
  createEmergencyCaseSchema,
  createEmergencyNoteSchema,
  idParams,
  listEmergencyCasesQuery,
  markEmergencyNoteErrorSchema,
  noteParams,
  nurseTasksQuery,
  updateEmergencyStatusSchema,
  updateEmergencyTriageSchema,
} from './emergency.schemas.ts';

export const emergencyController = {
  listCases: validate({ query: listEmergencyCasesQuery }, async (req, res) => {
    res.json(await emergencyService.listCases(authed(req.ctx), req.valid.query));
  }),

  createCase: validate({ body: createEmergencyCaseSchema }, async (req, res) => {
    res.status(201).json(await emergencyService.createCase(authed(req.ctx), req.valid.body));
  }),

  getCase: validate({ params: idParams }, async (req, res) => {
    res.json(await emergencyService.getCase(authed(req.ctx), req.valid.params.id));
  }),

  completeDetails: validate({ params: idParams, body: completeEmergencyDetailsSchema }, async (req, res) => {
    res.json(await emergencyService.completeDetails(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  updateTriage: validate({ params: idParams, body: updateEmergencyTriageSchema }, async (req, res) => {
    res.json(await emergencyService.updateTriage(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  addNote: validate({ params: idParams, body: createEmergencyNoteSchema }, async (req, res) => {
    res.status(201).json(await emergencyService.addNote(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  markNoteError: validate({ params: noteParams, body: markEmergencyNoteErrorSchema }, async (req, res) => {
    res.json(await emergencyService.markNoteError(authed(req.ctx), req.valid.params.id, req.valid.params.noteId, req.valid.body));
  }),

  updateStatus: validate({ params: idParams, body: updateEmergencyStatusSchema }, async (req, res) => {
    res.json(await emergencyService.updateStatus(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  admit: validate({ params: idParams, body: admitEmergencyCaseSchema }, async (req, res) => {
    res.json(await emergencyService.admit(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  nurseTasks: validate({ query: nurseTasksQuery }, async (req, res) => {
    res.json(await emergencyService.nurseTasks(authed(req.ctx), req.valid.query));
  }),
};
