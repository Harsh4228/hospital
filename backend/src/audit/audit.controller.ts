import { authed } from '../common/request-context.ts';
import { validate } from '../common/validate.ts';
import { auditLogQuery } from './audit.schemas.ts';
import { auditService } from './audit.service.ts';

export const auditController = {
  list: validate({ query: auditLogQuery }, async (req, res) => {
    res.json(await auditService.list(authed(req.ctx), req.valid.query));
  }),
};
