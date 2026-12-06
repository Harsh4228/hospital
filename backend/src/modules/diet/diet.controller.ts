import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  admissionParams,
  createDietOrderBody,
  createDietTypeBody,
  idParams,
  kitchenQuery,
  listDietTypesQuery,
  markServedBody,
  stopDietOrderBody,
  updateDietTypeBody,
} from './diet.schemas.ts';
import { dietService as s } from './diet.service.ts';

export const dietController = {
  listTypes: validate({ query: listDietTypesQuery }, async (req, res) => {
    res.json(await s.listTypes(authed(req.ctx), req.valid.query));
  }),

  createType: validate({ body: createDietTypeBody }, async (req, res) => {
    res.status(201).json({ data: await s.createType(authed(req.ctx), req.valid.body) });
  }),

  updateType: validate({ params: idParams, body: updateDietTypeBody }, async (req, res) => {
    res.json({ data: await s.updateType(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  admissionDiet: validate({ params: admissionParams }, async (req, res) => {
    res.json({ data: await s.admissionDiet(authed(req.ctx), req.valid.params.admissionId) });
  }),

  createOrder: validate({ params: admissionParams, body: createDietOrderBody }, async (req, res) => {
    res.status(201).json({ data: await s.createOrder(authed(req.ctx), req.valid.params.admissionId, req.valid.body) });
  }),

  stopOrder: validate({ params: idParams, body: stopDietOrderBody }, async (req, res) => {
    res.json({ data: await s.stopOrder(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  kitchen: validate({ query: kitchenQuery }, async (req, res) => {
    res.json({ data: await s.kitchen(authed(req.ctx), req.valid.query.date) });
  }),

  markServed: validate({ body: markServedBody }, async (req, res) => {
    res.status(201).json({ data: await s.markServed(authed(req.ctx), req.valid.body) });
  }),
};
