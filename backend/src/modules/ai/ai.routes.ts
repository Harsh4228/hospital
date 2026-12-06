import { createRouter } from '../../common/router.ts';
import { aiController as c } from './ai.controller.ts';

const r = createRouter();
const use = { permission: 'ai.use' } as const;
const usage = { permission: 'ai.usage.read' } as const;

// Any logged-in user may ask whether AI helpers are on, so screens can hide their buttons.
r.get('/ai/status', 'authenticated', c.status);

r.post('/ai/drafts/discharge-summary', use, c.dischargeSummary);
r.post('/ai/drafts/consult-note', use, c.consultNote);
r.post('/ai/drafts/lab-explanation', use, c.labExplanation);

r.get('/ai/requests', usage, c.listRequests);
r.get('/ai/usage', usage, c.usage);

export const aiRoutes = r.router;
