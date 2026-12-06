import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { misRangeQuery } from './mis.schemas.ts';
import { misService } from './mis.service.ts';

export const misController = {
  dashboard: validate({ query: misRangeQuery }, async (req, res) => {
    res.json({ data: await misService.dashboard(authed(req.ctx), req.valid.query) });
  }),

  doctors: validate({ query: misRangeQuery }, async (req, res) => {
    res.json({ data: await misService.doctorPerformance(authed(req.ctx), req.valid.query) });
  }),

  diseases: validate({ query: misRangeQuery }, async (req, res) => {
    res.json({ data: await misService.diseaseStats(authed(req.ctx), req.valid.query) });
  }),
};
