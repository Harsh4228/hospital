import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { admissionParams, createEntryBody, entryParams, flowsheetQuery, markEntryErrorBody } from './icu.schemas.ts';
import { icuService } from './icu.service.ts';

export const icuController = {
  patients: validate({}, async (req, res) => {
    res.json({ data: await icuService.listPatients(authed(req.ctx)) });
  }),

  flowsheet: validate({ params: admissionParams, query: flowsheetQuery }, async (req, res) => {
    res.json({ data: await icuService.flowsheet(authed(req.ctx), req.valid.params.admissionId, req.valid.query.date) });
  }),

  addEntry: validate({ params: admissionParams, body: createEntryBody }, async (req, res) => {
    res.status(201).json({ data: await icuService.addEntry(authed(req.ctx), req.valid.params.admissionId, req.valid.body) });
  }),

  markError: validate({ params: entryParams, body: markEntryErrorBody }, async (req, res) => {
    res.json({ data: await icuService.markError(authed(req.ctx), req.valid.params.admissionId, req.valid.params.entryId, req.valid.body) });
  }),
};
