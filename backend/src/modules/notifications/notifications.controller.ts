import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { idParams, listNotificationsQuery } from './notifications.schemas.ts';
import { notificationsService } from './notifications.service.ts';

export const notificationsController = {
  list: validate({ query: listNotificationsQuery }, async (req, res) => {
    res.json(await notificationsService.list(authed(req.ctx), req.valid.query));
  }),

  counts: validate({}, async (req, res) => {
    res.json({ data: await notificationsService.counts(authed(req.ctx)) });
  }),

  markRead: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await notificationsService.markRead(authed(req.ctx), req.valid.params.id) });
  }),

  markAllRead: validate({}, async (req, res) => {
    res.json({ data: await notificationsService.markAllRead(authed(req.ctx)) });
  }),

  acknowledge: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await notificationsService.acknowledge(authed(req.ctx), req.valid.params.id) });
  }),
};
