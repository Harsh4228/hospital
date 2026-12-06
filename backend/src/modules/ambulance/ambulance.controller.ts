import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  cancelTripBody,
  completeBody,
  createCrewBody,
  createTripBody,
  createVehicleBody,
  dispatchBody,
  idParams,
  listCrewQuery,
  listTripsQuery,
  listVehiclesQuery,
  locationBody,
  pickupBody,
  updateCrewBody,
  updateVehicleBody,
} from './ambulance.schemas.ts';
import { ambulanceService as s } from './ambulance.service.ts';

export const ambulanceController = {
  board: validate({}, async (req, res) => {
    res.json({ data: await s.board(authed(req.ctx)) });
  }),

  listVehicles: validate({ query: listVehiclesQuery }, async (req, res) => {
    res.json(await s.listVehicles(authed(req.ctx), req.valid.query));
  }),

  createVehicle: validate({ body: createVehicleBody }, async (req, res) => {
    res.status(201).json({ data: await s.createVehicle(authed(req.ctx), req.valid.body) });
  }),

  updateVehicle: validate({ params: idParams, body: updateVehicleBody }, async (req, res) => {
    res.json({ data: await s.updateVehicle(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listCrew: validate({ query: listCrewQuery }, async (req, res) => {
    res.json(await s.listCrew(authed(req.ctx), req.valid.query));
  }),

  createCrew: validate({ body: createCrewBody }, async (req, res) => {
    res.status(201).json({ data: await s.createCrew(authed(req.ctx), req.valid.body) });
  }),

  updateCrew: validate({ params: idParams, body: updateCrewBody }, async (req, res) => {
    res.json({ data: await s.updateCrew(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listTrips: validate({ query: listTripsQuery }, async (req, res) => {
    res.json(await s.listTrips(authed(req.ctx), req.valid.query));
  }),

  getTrip: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getTrip(authed(req.ctx), req.valid.params.id) });
  }),

  createTrip: validate({ body: createTripBody }, async (req, res) => {
    res.status(201).json({ data: await s.createTrip(authed(req.ctx), req.valid.body) });
  }),

  dispatch: validate({ params: idParams, body: dispatchBody }, async (req, res) => {
    res.json({ data: await s.dispatch(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  pickup: validate({ params: idParams, body: pickupBody }, async (req, res) => {
    res.json({ data: await s.pickup(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  complete: validate({ params: idParams, body: completeBody }, async (req, res) => {
    res.json({ data: await s.complete(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.odometerEndKm) });
  }),

  cancel: validate({ params: idParams, body: cancelTripBody }, async (req, res) => {
    res.json({ data: await s.cancel(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.reason) });
  }),

  updateLocation: validate({ params: idParams, body: locationBody }, async (req, res) => {
    res.json({ data: await s.updateLocation(authed(req.ctx), req.valid.params.id, req.valid.body.version, req.valid.body.location) });
  }),
};
