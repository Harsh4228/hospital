import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  corporateBody,
  creditNoteBody,
  idParams,
  listCorporatesQuery,
  listCreditNotesQuery,
  listTariffsQuery,
  tariffBody,
  tariffForPatientQuery,
  tariffRatesBody,
  updateCorporateBody,
  updateTariffBody,
} from './billing.schemas.ts';
import { tariffsService } from './tariffs.service.ts';

export const tariffsController = {
  listTariffs: validate({ query: listTariffsQuery }, async (req, res) => {
    res.json(await tariffsService.listTariffs(authed(req.ctx), req.valid.query));
  }),
  getTariff: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await tariffsService.getTariff(authed(req.ctx), req.valid.params.id) });
  }),
  createTariff: validate({ body: tariffBody }, async (req, res) => {
    res.status(201).json({ data: await tariffsService.createTariff(authed(req.ctx), req.valid.body) });
  }),
  updateTariff: validate({ params: idParams, body: updateTariffBody }, async (req, res) => {
    res.json({ data: await tariffsService.updateTariff(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  setRates: validate({ params: idParams, body: tariffRatesBody }, async (req, res) => {
    res.json({ data: await tariffsService.setRates(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  tariffForPatient: validate({ query: tariffForPatientQuery }, async (req, res) => {
    res.json({ data: await tariffsService.tariffForPatient(authed(req.ctx), req.valid.query.patientId) });
  }),

  listCorporates: validate({ query: listCorporatesQuery }, async (req, res) => {
    res.json(await tariffsService.listCorporates(authed(req.ctx), req.valid.query));
  }),
  getCorporate: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await tariffsService.getCorporate(authed(req.ctx), req.valid.params.id) });
  }),
  createCorporate: validate({ body: corporateBody }, async (req, res) => {
    res.status(201).json({ data: await tariffsService.createCorporate(authed(req.ctx), req.valid.body) });
  }),
  updateCorporate: validate({ params: idParams, body: updateCorporateBody }, async (req, res) => {
    res.json({ data: await tariffsService.updateCorporate(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  issueCreditNote: validate({ params: idParams, body: creditNoteBody }, async (req, res) => {
    res.status(201).json({ data: await tariffsService.issueCreditNote(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  listCreditNotes: validate({ query: listCreditNotesQuery }, async (req, res) => {
    res.json(await tariffsService.listCreditNotes(authed(req.ctx), req.valid.query));
  }),
};
