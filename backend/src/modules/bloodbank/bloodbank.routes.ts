import { createRouter } from '../../common/router.ts';
import { bloodbankController as c } from './bloodbank.controller.ts';

const r = createRouter();
const read = { permission: 'bloodbank.read' } as const;
const donors = { permission: 'bloodbank.donors.manage' } as const;
const stock = { permission: 'bloodbank.stock.manage' } as const;

r.get('/bloodbank/stock', read, c.stock);

r.get('/bloodbank/donors', read, c.listDonors);
r.post('/bloodbank/donors', donors, c.registerDonor);
r.get('/bloodbank/donors/:id', read, c.getDonor);
r.patch('/bloodbank/donors/:id', donors, c.updateDonor);

r.get('/bloodbank/donations', read, c.listDonations);
r.post('/bloodbank/donations', donors, c.recordDonation);
r.get('/bloodbank/donations/:id', read, c.getDonation);
r.post('/bloodbank/donations/:id/screening', stock, c.screenDonation);

r.get('/bloodbank/units', read, c.listUnits);
r.post('/bloodbank/units/:id/discard', stock, c.discardUnit);

r.get('/bloodbank/requests', read, c.listRequests);
r.post('/bloodbank/requests', { permission: 'bloodbank.requests.create' }, c.createRequest);
r.get('/bloodbank/requests/:id', read, c.getRequest);
r.post('/bloodbank/requests/:id/cancel', { permission: 'bloodbank.requests.create' }, c.cancelRequest);
r.post('/bloodbank/requests/:id/crossmatches', { permission: 'bloodbank.crossmatch' }, c.crossmatch);
r.post('/bloodbank/requests/:id/issue', { permission: 'bloodbank.issue' }, c.issue);
// Ward nurses report reactions as well as the blood bank, so either permission may record one.
r.post('/bloodbank/requests/:id/reactions', { anyPermission: ['bloodbank.issue', 'bloodbank.requests.create'] }, c.recordReaction);

export const bloodbankRoutes = r.router;
