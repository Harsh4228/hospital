import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  campaignBody,
  campaignMessageBody,
  complaintBody,
  complaintStatusBody,
  completeTaskBody,
  createTaskBody,
  idParams,
  leadBody,
  leadStatusBody,
  listCampaignsQuery,
  listComplaintsQuery,
  listFeedbackQuery,
  listLeadsQuery,
  listReferralSourcesQuery,
  listTasksQuery,
  referralReportQuery,
  referralSourceBody,
  updateCampaignBody,
  updateComplaintBody,
  updateLeadBody,
  updateReferralSourceBody,
} from './crm.schemas.ts';
import { crmService as s } from './crm.service.ts';

export const crmController = {
  assignees: validate({}, async (req, res) => {
    res.json({ data: await s.assignees(authed(req.ctx)) });
  }),

  listLeads: validate({ query: listLeadsQuery }, async (req, res) => {
    res.json(await s.listLeads(authed(req.ctx), req.valid.query));
  }),
  getLead: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getLead(authed(req.ctx), req.valid.params.id) });
  }),
  createLead: validate({ body: leadBody }, async (req, res) => {
    res.status(201).json({ data: await s.createLead(authed(req.ctx), req.valid.body) });
  }),
  updateLead: validate({ params: idParams, body: updateLeadBody }, async (req, res) => {
    res.json({ data: await s.updateLead(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  changeLeadStatus: validate({ params: idParams, body: leadStatusBody }, async (req, res) => {
    res.json({ data: await s.changeLeadStatus(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listTasks: validate({ query: listTasksQuery }, async (req, res) => {
    res.json(await s.listTasks(authed(req.ctx), req.valid.query));
  }),
  createTask: validate({ body: createTaskBody }, async (req, res) => {
    res.status(201).json({ data: await s.createTask(authed(req.ctx), req.valid.body) });
  }),
  completeTask: validate({ params: idParams, body: completeTaskBody }, async (req, res) => {
    res.json({ data: await s.completeTask(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listCampaigns: validate({ query: listCampaignsQuery }, async (req, res) => {
    res.json(await s.listCampaigns(authed(req.ctx), req.valid.query));
  }),
  createCampaign: validate({ body: campaignBody }, async (req, res) => {
    res.status(201).json({ data: await s.createCampaign(authed(req.ctx), req.valid.body) });
  }),
  updateCampaign: validate({ params: idParams, body: updateCampaignBody }, async (req, res) => {
    res.json({ data: await s.updateCampaign(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  sendCampaignMessage: validate({ params: idParams, body: campaignMessageBody }, async (req, res) => {
    res.status(201).json({ data: await s.sendCampaignMessage(authed(req.ctx), req.valid.params.id, req.valid.body.body) });
  }),

  listReferralSources: validate({ query: listReferralSourcesQuery }, async (req, res) => {
    res.json(await s.listReferralSources(authed(req.ctx), req.valid.query));
  }),
  createReferralSource: validate({ body: referralSourceBody }, async (req, res) => {
    res.status(201).json({ data: await s.createReferralSource(authed(req.ctx), req.valid.body) });
  }),
  updateReferralSource: validate({ params: idParams, body: updateReferralSourceBody }, async (req, res) => {
    res.json({ data: await s.updateReferralSource(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  referralReport: validate({ query: referralReportQuery }, async (req, res) => {
    res.json({ data: await s.referralReport(authed(req.ctx), req.valid.query) });
  }),

  listComplaints: validate({ query: listComplaintsQuery }, async (req, res) => {
    res.json(await s.listComplaints(authed(req.ctx), req.valid.query));
  }),
  getComplaint: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await s.getComplaint(authed(req.ctx), req.valid.params.id) });
  }),
  createComplaint: validate({ body: complaintBody }, async (req, res) => {
    res.status(201).json({ data: await s.createComplaint(authed(req.ctx), req.valid.body) });
  }),
  updateComplaint: validate({ params: idParams, body: updateComplaintBody }, async (req, res) => {
    res.json({ data: await s.updateComplaint(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  changeComplaintStatus: validate({ params: idParams, body: complaintStatusBody }, async (req, res) => {
    res.json({ data: await s.changeComplaintStatus(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listFeedback: validate({ query: listFeedbackQuery }, async (req, res) => {
    res.json(await s.listFeedback(authed(req.ctx), req.valid.query));
  }),
};
