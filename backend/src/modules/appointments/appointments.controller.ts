import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  callNextBody,
  changeStatusBody,
  createAppointmentBody,
  doctorsQuery,
  idParams,
  listAppointmentsQuery,
  queueBoardQuery,
  rescheduleBody,
  slotsQuery,
  videoLinkBody,
} from './appointments.schemas.ts';
import { appointmentsService } from './appointments.service.ts';

export const appointmentsController = {
  doctors: validate({ query: doctorsQuery }, async (req, res) => {
    res.json({ data: await appointmentsService.doctors(authed(req.ctx), req.valid.query.date, req.valid.query.departmentId) });
  }),

  slots: validate({ query: slotsQuery }, async (req, res) => {
    res.json({ data: await appointmentsService.slots(authed(req.ctx), req.valid.query.doctorId, req.valid.query.date) });
  }),

  list: validate({ query: listAppointmentsQuery }, async (req, res) => {
    res.json(await appointmentsService.list(authed(req.ctx), req.valid.query));
  }),

  get: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await appointmentsService.get(authed(req.ctx), req.valid.params.id) });
  }),

  book: validate({ body: createAppointmentBody }, async (req, res) => {
    res.status(201).json({ data: await appointmentsService.book(authed(req.ctx), req.valid.body) });
  }),

  changeStatus: validate({ params: idParams, body: changeStatusBody }, async (req, res) => {
    res.json({ data: await appointmentsService.changeStatus(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  reschedule: validate({ params: idParams, body: rescheduleBody }, async (req, res) => {
    res.json({ data: await appointmentsService.reschedule(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  callNext: validate({ body: callNextBody }, async (req, res) => {
    res.json({ data: await appointmentsService.callNext(authed(req.ctx), req.valid.body.doctorId) });
  }),

  queueBoard: validate({ query: queueBoardQuery }, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await appointmentsService.queueBoard(authed(req.ctx), req.valid.query) });
  }),

  remind: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await appointmentsService.remind(authed(req.ctx), req.valid.params.id) });
  }),

  setVideoLink: validate({ params: idParams, body: videoLinkBody }, async (req, res) => {
    res.json({ data: await appointmentsService.setVideoLink(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
