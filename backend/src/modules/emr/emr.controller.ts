import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { createProblemBody, enteredInErrorBody, listProblemsQuery, patientParams, problemParams, updateProblemBody } from './emr.schemas.ts';
import { emrService as s } from './emr.service.ts';

export const emrController = {
  summary: validate({ params: patientParams }, async (req, res) => {
    res.json({ data: await s.summary(authed(req.ctx), req.valid.params.patientId) });
  }),

  listProblems: validate({ params: patientParams, query: listProblemsQuery }, async (req, res) => {
    res.json(await s.listProblems(authed(req.ctx), req.valid.params.patientId, req.valid.query));
  }),

  getProblem: validate({ params: problemParams }, async (req, res) => {
    res.json({ data: await s.getProblem(authed(req.ctx), req.valid.params.patientId, req.valid.params.problemId) });
  }),

  addProblem: validate({ params: patientParams, body: createProblemBody }, async (req, res) => {
    res.status(201).json({ data: await s.addProblem(authed(req.ctx), req.valid.params.patientId, req.valid.body) });
  }),

  updateProblem: validate({ params: problemParams, body: updateProblemBody }, async (req, res) => {
    res.json({ data: await s.updateProblem(authed(req.ctx), req.valid.params.patientId, req.valid.params.problemId, req.valid.body) });
  }),

  markEnteredInError: validate({ params: problemParams, body: enteredInErrorBody }, async (req, res) => {
    const { patientId, problemId } = req.valid.params;
    res.json({ data: await s.markEnteredInError(authed(req.ctx), patientId, problemId, req.valid.body.version, req.valid.body.reason) });
  }),
};
