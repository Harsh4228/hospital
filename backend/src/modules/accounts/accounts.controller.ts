import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  createGroupBody,
  createLedgerBody,
  createVoucherBody,
  dateQuery,
  dayEndBody,
  idParams,
  listVouchersQuery,
  rangeQuery,
  reverseBody,
  trialBalanceQuery,
  updateLedgerBody,
} from './accounts.schemas.ts';
import { accountsService as s } from './accounts.service.ts';

export const accountsController = {
  chart: validate({}, async (req, res) => {
    res.json({ data: await s.chart(authed(req.ctx)) });
  }),

  createGroup: validate({ body: createGroupBody }, async (req, res) => {
    res.status(201).json({ data: await s.createGroup(authed(req.ctx), req.valid.body) });
  }),

  createLedger: validate({ body: createLedgerBody }, async (req, res) => {
    res.status(201).json({ data: await s.createLedger(authed(req.ctx), req.valid.body) });
  }),

  updateLedger: validate({ params: idParams, body: updateLedgerBody }, async (req, res) => {
    res.json({ data: await s.updateLedger(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  ledgerStatement: validate({ params: idParams, query: rangeQuery }, async (req, res) => {
    res.json({ data: await s.ledgerStatement(authed(req.ctx), req.valid.params.id, req.valid.query) });
  }),

  listVouchers: validate({ query: listVouchersQuery }, async (req, res) => {
    res.json(await s.listVouchers(authed(req.ctx), req.valid.query));
  }),

  getVoucher: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getVoucher(authed(req.ctx), req.valid.params.id) });
  }),

  createVoucher: validate({ body: createVoucherBody }, async (req, res) => {
    res.status(201).json({ data: await s.createVoucher(authed(req.ctx), req.valid.body) });
  }),

  reverseVoucher: validate({ params: idParams, body: reverseBody }, async (req, res) => {
    res.status(201).json({ data: await s.reverseVoucher(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  dayEndPreview: validate({ query: dateQuery }, async (req, res) => {
    res.json({ data: await s.dayEndPreview(authed(req.ctx), req.valid.query.date) });
  }),

  postDayEnd: validate({ body: dayEndBody }, async (req, res) => {
    res.status(201).json({ data: await s.postDayEnd(authed(req.ctx), req.valid.body.date) });
  }),

  trialBalance: validate({ query: trialBalanceQuery }, async (req, res) => {
    res.json({ data: await s.trialBalance(authed(req.ctx), req.valid.query.asOn) });
  }),

  dayBook: validate({ query: dateQuery }, async (req, res) => {
    res.json({ data: await s.dayBook(authed(req.ctx), req.valid.query.date) });
  }),

  tallyExport: validate({ query: rangeQuery }, async (req, res) => {
    const file = await s.tallyExport(authed(req.ctx), req.valid.query);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.xml);
  }),
};
