import { createRouter } from '../../common/router.ts';
import { crmController as c } from './crm.controller.ts';

const r = createRouter();
const read = { permission: 'crm.read' } as const;
const manage = { permission: 'crm.manage' } as const;
const complaints = { permission: 'crm.complaints.manage' } as const;

r.get('/crm/assignees', read, c.assignees);

r.get('/crm/leads', read, c.listLeads);
r.post('/crm/leads', manage, c.createLead);
r.get('/crm/leads/:id', read, c.getLead);
r.patch('/crm/leads/:id', manage, c.updateLead);
r.post('/crm/leads/:id/status', manage, c.changeLeadStatus);

r.get('/crm/tasks', read, c.listTasks);
r.post('/crm/tasks', manage, c.createTask);
r.post('/crm/tasks/:id/complete', manage, c.completeTask);

r.get('/crm/campaigns', read, c.listCampaigns);
r.post('/crm/campaigns', manage, c.createCampaign);
r.patch('/crm/campaigns/:id', manage, c.updateCampaign);
r.post('/crm/campaigns/:id/messages', manage, c.sendCampaignMessage);

r.get('/crm/referral-sources', read, c.listReferralSources);
r.post('/crm/referral-sources', manage, c.createReferralSource);
r.get('/crm/referral-sources/report', read, c.referralReport);
r.patch('/crm/referral-sources/:id', manage, c.updateReferralSource);

r.get('/crm/complaints', read, c.listComplaints);
r.post('/crm/complaints', complaints, c.createComplaint);
r.get('/crm/complaints/:id', read, c.getComplaint);
r.patch('/crm/complaints/:id', complaints, c.updateComplaint);
r.post('/crm/complaints/:id/status', complaints, c.changeComplaintStatus);

r.get('/crm/feedback', read, c.listFeedback);

export const crmRoutes = r.router;
