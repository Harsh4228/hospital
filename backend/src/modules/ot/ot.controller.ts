import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  addendumBody,
  checklistBody,
  createSurgeryBody,
  idParams,
  listSurgeriesQuery,
  listTheatresQuery,
  notesBody,
  rescheduleBody,
  scheduleQuery,
  statusBody,
  theatreBody,
  updateTheatreBody,
} from './ot.schemas.ts';
import { otService } from './ot.service.ts';

export const otController = {
  listTheatres: validate({ query: listTheatresQuery }, async (req, res) => {
    res.json({ data: await otService.listTheatres(authed(req.ctx), req.valid.query.includeInactive ?? false) });
  }),
  createTheatre: validate({ body: theatreBody }, async (req, res) => {
    res.status(201).json({ data: await otService.createTheatre(authed(req.ctx), req.valid.body) });
  }),
  updateTheatre: validate({ params: idParams, body: updateTheatreBody }, async (req, res) => {
    res.json({ data: await otService.updateTheatre(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  schedule: validate({ query: scheduleQuery }, async (req, res) => {
    res.json({ data: await otService.schedule(authed(req.ctx), req.valid.query.date) });
  }),
  list: validate({ query: listSurgeriesQuery }, async (req, res) => {
    res.json(await otService.list(authed(req.ctx), req.valid.query));
  }),
  get: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await otService.get(authed(req.ctx), req.valid.params.id) });
  }),
  book: validate({ body: createSurgeryBody }, async (req, res) => {
    res.status(201).json({ data: await otService.book(authed(req.ctx), req.valid.body) });
  }),
  reschedule: validate({ params: idParams, body: rescheduleBody }, async (req, res) => {
    res.json({ data: await otService.reschedule(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  checklist: validate({ params: idParams, body: checklistBody }, async (req, res) => {
    res.json({ data: await otService.tickChecklist(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  status: validate({ params: idParams, body: statusBody }, async (req, res) => {
    res.json({ data: await otService.setStatus(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  notes: validate({ params: idParams, body: notesBody }, async (req, res) => {
    res.json({ data: await otService.saveNotes(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  addendum: validate({ params: idParams, body: addendumBody }, async (req, res) => {
    res.status(201).json({ data: await otService.addAddendum(authed(req.ctx), req.valid.params.id, req.valid.body.note) });
  }),
};
