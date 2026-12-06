import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  applyLeaveBody,
  attendanceQuery,
  balanceQuery,
  cancelLeaveBody,
  createCredentialBody,
  createLeaveTypeBody,
  createRunBody,
  createShiftBody,
  decideLeaveBody,
  idParams,
  listCredentialsQuery,
  listLeaveQuery,
  listRunsQuery,
  listShiftsQuery,
  listStructuresQuery,
  markAttendanceBody,
  markSelfBody,
  rosterQuery,
  runActionBody,
  salaryStructureBody,
  saveRosterBody,
  selfBalanceQuery,
  selfLeaveQuery,
  selfMonthQuery,
  staffParams,
  updateCredentialBody,
  updateLeaveTypeBody,
  updateShiftBody,
} from './hr.schemas.ts';
import { hrService as s } from './hr.service.ts';

export const hrController = {
  listShifts: validate({ query: listShiftsQuery }, async (req, res) => {
    res.json(await s.listShifts(authed(req.ctx), req.valid.query));
  }),
  createShift: validate({ body: createShiftBody }, async (req, res) => {
    res.status(201).json({ data: await s.createShift(authed(req.ctx), req.valid.body) });
  }),
  updateShift: validate({ params: idParams, body: updateShiftBody }, async (req, res) => {
    res.json({ data: await s.updateShift(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  roster: validate({ query: rosterQuery }, async (req, res) => {
    res.json({ data: await s.roster(authed(req.ctx), req.valid.query) });
  }),
  saveRoster: validate({ body: saveRosterBody }, async (req, res) => {
    res.json({ data: await s.saveRoster(authed(req.ctx), req.valid.body) });
  }),

  checkIn: validate({ body: markAttendanceBody }, async (req, res) => {
    res.status(201).json({ data: await s.markIn(authed(req.ctx), req.valid.body) });
  }),
  checkOut: validate({ body: markAttendanceBody }, async (req, res) => {
    res.json({ data: await s.markOut(authed(req.ctx), req.valid.body) });
  }),
  selfCheckIn: validate({ body: markSelfBody }, async (req, res) => {
    res.status(201).json({ data: await s.selfIn(authed(req.ctx), req.valid.body.note) });
  }),
  selfCheckOut: validate({ body: markSelfBody }, async (req, res) => {
    res.json({ data: await s.selfOut(authed(req.ctx), req.valid.body.note) });
  }),
  monthAttendance: validate({ query: attendanceQuery }, async (req, res) => {
    res.json({ data: await s.monthAttendance(authed(req.ctx), req.valid.query.staffId, req.valid.query.month) });
  }),
  selfMonthAttendance: validate({ query: selfMonthQuery }, async (req, res) => {
    res.json({ data: await s.selfMonthAttendance(authed(req.ctx), req.valid.query.month) });
  }),

  listLeaveTypes: validate({}, async (req, res) => {
    res.json(await s.listLeaveTypes(authed(req.ctx)));
  }),
  createLeaveType: validate({ body: createLeaveTypeBody }, async (req, res) => {
    res.status(201).json({ data: await s.createLeaveType(authed(req.ctx), req.valid.body) });
  }),
  updateLeaveType: validate({ params: idParams, body: updateLeaveTypeBody }, async (req, res) => {
    res.json({ data: await s.updateLeaveType(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listLeave: validate({ query: listLeaveQuery }, async (req, res) => {
    res.json(await s.listLeave(authed(req.ctx), req.valid.query));
  }),
  listOwnLeave: validate({ query: selfLeaveQuery }, async (req, res) => {
    res.json(await s.listOwnLeave(authed(req.ctx), req.valid.query));
  }),
  applyLeave: validate({ body: applyLeaveBody }, async (req, res) => {
    res.status(201).json({ data: await s.applyLeave(authed(req.ctx), req.valid.body) });
  }),
  approveLeave: validate({ params: idParams, body: decideLeaveBody }, async (req, res) => {
    res.json({ data: await s.decideLeave(authed(req.ctx), req.valid.params.id, req.valid.body.version, 'APPROVED', req.valid.body.note) });
  }),
  rejectLeave: validate({ params: idParams, body: decideLeaveBody }, async (req, res) => {
    res.json({ data: await s.decideLeave(authed(req.ctx), req.valid.params.id, req.valid.body.version, 'REJECTED', req.valid.body.note) });
  }),
  cancelLeave: validate({ params: idParams, body: cancelLeaveBody }, async (req, res) => {
    res.json({ data: await s.cancelLeave(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),
  balance: validate({ query: balanceQuery }, async (req, res) => {
    res.json({ data: await s.balance(authed(req.ctx), req.valid.query.staffId, req.valid.query.year) });
  }),
  ownBalance: validate({ query: selfBalanceQuery }, async (req, res) => {
    res.json({ data: await s.ownBalance(authed(req.ctx), req.valid.query.year) });
  }),

  listCredentials: validate({ query: listCredentialsQuery }, async (req, res) => {
    res.json(await s.listCredentials(authed(req.ctx), req.valid.query));
  }),
  createCredential: validate({ body: createCredentialBody }, async (req, res) => {
    res.status(201).json({ data: await s.createCredential(authed(req.ctx), req.valid.body) });
  }),
  updateCredential: validate({ params: idParams, body: updateCredentialBody }, async (req, res) => {
    res.json({ data: await s.updateCredential(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  // multipart/form-data with the file in "file" (parsed by multer in the route).
  uploadCredentialDocument: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.uploadCredentialDocument(authed(req.ctx), req.valid.params.id, req.file) });
  }),
  openCredentialDocument: validate({ params: idParams }, async (req, res) => {
    const file = await s.openCredentialDocument(authed(req.ctx), req.valid.params.id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.pipe(res);
  }),

  listStructures: validate({ query: listStructuresQuery }, async (req, res) => {
    res.json(await s.listStructures(authed(req.ctx), req.valid.query));
  }),
  getStructure: validate({ params: staffParams }, async (req, res) => {
    res.json({ data: await s.getStructure(authed(req.ctx), req.valid.params.staffId) });
  }),
  saveStructure: validate({ params: staffParams, body: salaryStructureBody }, async (req, res) => {
    res.json({ data: await s.saveStructure(authed(req.ctx), req.valid.params.staffId, req.valid.body) });
  }),

  listRuns: validate({ query: listRunsQuery }, async (req, res) => {
    res.json(await s.listRuns(authed(req.ctx), req.valid.query));
  }),
  createRun: validate({ body: createRunBody }, async (req, res) => {
    res.status(201).json({ data: await s.createRun(authed(req.ctx), req.valid.body) });
  }),
  getRun: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getRun(authed(req.ctx), req.valid.params.id) });
  }),
  recomputeRun: validate({ params: idParams, body: runActionBody }, async (req, res) => {
    res.json({ data: await s.recomputeRun(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),
  finaliseRun: validate({ params: idParams, body: runActionBody }, async (req, res) => {
    res.json({ data: await s.finaliseRun(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),
  getPayslip: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getPayslip(authed(req.ctx), req.valid.params.id) });
  }),
};
