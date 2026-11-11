import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  createBedBody,
  createBedTariffBody,
  createRoomBody,
  createWardBody,
  idParams,
  listBedsQuery,
  listTariffsQuery,
  updateBedBody,
  updateBedStatusBody,
  updateWardBody,
} from './beds.schemas.ts';
import { bedsService } from './beds.service.ts';

export const bedsController = {
  listBeds: validate({ query: listBedsQuery }, async (req, res) => {
    res.json(await bedsService.listBeds(authed(req.ctx), req.valid.query));
  }),

  getBed: validate({ params: idParams }, async (req, res) => {
    res.json(await bedsService.getBed(authed(req.ctx), req.valid.params.id));
  }),

  updateBedStatus: validate({ params: idParams, body: updateBedStatusBody }, async (req, res) => {
    res.json(await bedsService.updateStatus(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  listWards: validate({}, async (req, res) => {
    res.json(await bedsService.listWards(authed(req.ctx)));
  }),

  createWard: validate({ body: createWardBody }, async (req, res) => {
    res.status(201).json(await bedsService.createWard(authed(req.ctx), req.valid.body));
  }),

  updateWard: validate({ params: idParams, body: updateWardBody }, async (req, res) => {
    res.json(await bedsService.updateWard(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  createRoom: validate({ body: createRoomBody }, async (req, res) => {
    res.status(201).json(await bedsService.createRoom(authed(req.ctx), req.valid.body));
  }),

  createBed: validate({ body: createBedBody }, async (req, res) => {
    res.status(201).json(await bedsService.createBed(authed(req.ctx), req.valid.body));
  }),

  updateBed: validate({ params: idParams, body: updateBedBody }, async (req, res) => {
    res.json(await bedsService.updateBed(authed(req.ctx), req.valid.params.id, req.valid.body));
  }),

  listTariffs: validate({ query: listTariffsQuery }, async (req, res) => {
    res.json(await bedsService.listTariffs(authed(req.ctx), req.valid.query));
  }),

  createTariff: validate({ body: createBedTariffBody }, async (req, res) => {
    res.status(201).json(await bedsService.createTariff(authed(req.ctx), req.valid.body));
  }),
};

