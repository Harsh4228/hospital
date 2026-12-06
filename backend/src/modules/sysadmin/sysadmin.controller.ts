import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { createAnnouncementBody, createBackupBody, idParams, listAnnouncementsQuery, listBackupsQuery, updateAnnouncementBody, versionBody, versionQuery } from './sysadmin.schemas.ts';
import { sysadminService as s } from './sysadmin.service.ts';

export const sysadminController = {
  status: validate({}, async (req, res) => {
    res.json({ data: await s.status(authed(req.ctx)) });
  }),

  listAnnouncements: validate({ query: listAnnouncementsQuery }, async (req, res) => {
    res.json(await s.listAnnouncements(authed(req.ctx), req.valid.query));
  }),

  activeAnnouncements: validate({}, async (req, res) => {
    res.json({ data: await s.activeAnnouncements(authed(req.ctx)) });
  }),

  getAnnouncement: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getAnnouncement(authed(req.ctx), req.valid.params.id) });
  }),

  createAnnouncement: validate({ body: createAnnouncementBody }, async (req, res) => {
    res.status(201).json({ data: await s.createAnnouncement(authed(req.ctx), req.valid.body) });
  }),

  updateAnnouncement: validate({ params: idParams, body: updateAnnouncementBody }, async (req, res) => {
    res.json({ data: await s.updateAnnouncement(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  endAnnouncement: validate({ params: idParams, body: versionBody }, async (req, res) => {
    res.json({ data: await s.endAnnouncement(authed(req.ctx), req.valid.params.id, req.valid.body.version) });
  }),

  deleteAnnouncement: validate({ params: idParams, query: versionQuery }, async (req, res) => {
    await s.deleteAnnouncement(authed(req.ctx), req.valid.params.id, req.valid.query.version);
    res.status(204).end();
  }),

  listBackups: validate({ query: listBackupsQuery }, async (req, res) => {
    res.json(await s.listBackups(authed(req.ctx), req.valid.query));
  }),

  recordBackup: validate({ body: createBackupBody }, async (req, res) => {
    res.status(201).json({ data: await s.recordBackup(authed(req.ctx), req.valid.body) });
  }),
};
