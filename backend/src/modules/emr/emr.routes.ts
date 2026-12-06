import { createRouter } from '../../common/router.ts';
import { emrController as c } from './emr.controller.ts';

const r = createRouter();
const read = { permission: 'emr.read' } as const;
const manage = { permission: 'emr.problems.manage' } as const;

r.get('/emr/patients/:patientId/summary', read, c.summary);
r.get('/emr/patients/:patientId/problems', read, c.listProblems);
r.post('/emr/patients/:patientId/problems', manage, c.addProblem);
r.get('/emr/patients/:patientId/problems/:problemId', read, c.getProblem);
r.patch('/emr/patients/:patientId/problems/:problemId', manage, c.updateProblem);
r.post('/emr/patients/:patientId/problems/:problemId/entered-in-error', manage, c.markEnteredInError);

export const emrRoutes = r.router;
