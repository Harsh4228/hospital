import type { Response } from 'express';
import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { reportsExcel } from './reports.excel.ts';
import { dailySummaryQuery, pendingDuesExportQuery, pendingDuesQuery, rangeQuery } from './reports.schemas.ts';
import { reportsService } from './reports.service.ts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function sendWorkbook(res: Response, filename: string, buffer: Buffer) {
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
}

export const reportsController = {
  dailySummary: validate({ query: dailySummaryQuery }, async (req, res) => {
    res.json({ data: await reportsService.dailySummary(authed(req.ctx), req.valid.query) });
  }),

  exportDailySummary: validate({ query: dailySummaryQuery }, async (req, res) => {
    const report = await reportsService.dailySummary(authed(req.ctx), req.valid.query);
    sendWorkbook(res, `daily-summary-${report.date}`, await reportsExcel.dailySummary(report));
  }),

  revenue: validate({ query: rangeQuery }, async (req, res) => {
    res.json({ data: await reportsService.revenue(authed(req.ctx), req.valid.query) });
  }),

  exportRevenue: validate({ query: rangeQuery }, async (req, res) => {
    const report = await reportsService.revenue(authed(req.ctx), req.valid.query);
    sendWorkbook(res, `revenue-${report.from}-to-${report.to}`, await reportsExcel.revenue(report));
  }),

  bedOccupancy: validate({}, async (req, res) => {
    res.json({ data: await reportsService.bedOccupancy(authed(req.ctx)) });
  }),

  exportBedOccupancy: validate({}, async (req, res) => {
    const report = await reportsService.bedOccupancy(authed(req.ctx));
    sendWorkbook(res, 'bed-occupancy', await reportsExcel.bedOccupancy(report));
  }),

  pharmacy: validate({ query: rangeQuery }, async (req, res) => {
    res.json({ data: await reportsService.pharmacy(authed(req.ctx), req.valid.query) });
  }),

  exportPharmacy: validate({ query: rangeQuery }, async (req, res) => {
    const report = await reportsService.pharmacy(authed(req.ctx), req.valid.query);
    sendWorkbook(res, `pharmacy-${report.from}-to-${report.to}`, await reportsExcel.pharmacy(report));
  }),

  pendingDues: validate({ query: pendingDuesQuery }, async (req, res) => {
    res.json(await reportsService.pendingDues(authed(req.ctx), req.valid.query));
  }),

  exportPendingDues: validate({ query: pendingDuesExportQuery }, async (req, res) => {
    const report = await reportsService.pendingDuesForExport(authed(req.ctx), req.valid.query);
    sendWorkbook(res, 'pending-dues', await reportsExcel.pendingDues(report));
  }),
};
