import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { createAccountBody, createStaffBody, feesBody, leaveBody, leaveParams, listStaffQuery, scheduleBody, staffParams, updateStaffBody } from './staff.schemas.ts';
import { staffService } from './staff.service.ts';

export const staffController = {
  list: validate({ query: listStaffQuery }, async (req, res) => {
    res.json(await staffService.list(authed(req.ctx), req.valid.query));
  }),

  get: validate({ params: staffParams }, async (req, res) => {
    res.json({ data: await staffService.get(authed(req.ctx), req.valid.params.id) });
  }),

  create: validate({ body: createStaffBody }, async (req, res) => {
    res.status(201).json({ data: await staffService.create(authed(req.ctx), req.valid.body) });
  }),

  update: validate({ params: staffParams, body: updateStaffBody }, async (req, res) => {
    res.json({ data: await staffService.update(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  createAccount: validate({ params: staffParams, body: createAccountBody }, async (req, res) => {
    res.status(201).json({ data: await staffService.createAccount(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  setFees: validate({ params: staffParams, body: feesBody }, async (req, res) => {
    res.json({ data: await staffService.setFees(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  setSchedule: validate({ params: staffParams, body: scheduleBody }, async (req, res) => {
    res.json({ data: await staffService.setSchedule(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  addLeave: validate({ params: staffParams, body: leaveBody }, async (req, res) => {
    res.status(201).json({ data: await staffService.addLeave(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  cancelLeave: validate({ params: leaveParams }, async (req, res) => {
    res.json({ data: await staffService.cancelLeave(authed(req.ctx), req.valid.params.id, req.valid.params.leaveId) });
  }),
};
