// Store purchase orders, insurance, accounts, HR, diet, housekeeping, assets, ambulance, mortuary,
// CRM, quality and the patient portal, each done by the desk that owns it, on the same hospital.
import type { DemoStep, Data } from './context.ts';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

export const operationsDemo: DemoStep = async (c) => {
  const { S, P, log, dept, stay } = c;
  const desk = (key: string, fullName: string, designation: string, role: string, phone: string, staffType: 'ADMINISTRATIVE' | 'OTHER' | 'TECHNICIAN' = 'ADMINISTRATIVE') =>
    c.addStaff({ key, fullName, staffType, designation, dept: null, roles: [role], phone, email: `${key}@sanjeevani.example` });

  // ---- Store: purchase order -> approval by the administrator -> receipt against it -> return ----
  const store = S('thakor').call;
  await c.refused('PO_WRONG_STATUS', async () => {
    const draft = await store('POST', '/inventory/purchase-orders', { supplierId: c.storeSupplierId, expectedDate: c.dayIn(3), notes: null, lines: [{ itemId: c.item['MASK-3P'], quantity: 100, unitRateMinor: 300, taxRateBasisPoints: 500 }] });
    await S('kapadia').call('POST', `/inventory/purchase-orders/${draft.id}/approve`, { version: draft.version });
  });
  let po = await store('POST', '/inventory/purchase-orders', {
    supplierId: c.storeSupplierId, expectedDate: c.dayIn(2), notes: 'Monthly consumables',
    lines: [
      { itemId: c.item['GLV-EXM'], quantity: 40, unitRateMinor: 32_000, taxRateBasisPoints: 1200 },
      { itemId: c.item['SYR-5'], quantity: 2000, unitRateMinor: 450, taxRateBasisPoints: 1200 },
      { itemId: c.item['CANN-20'], quantity: 500, unitRateMinor: 1800, taxRateBasisPoints: 1200 },
    ],
  });
  po = await store('POST', `/inventory/purchase-orders/${po.id}/submit`, { version: po.version });
  po = await S('kapadia').call('POST', `/inventory/purchase-orders/${po.id}/approve`, { version: po.version });
  po = await store('GET', `/inventory/purchase-orders/${po.id}`);
  const line = (itemId: string | undefined) => po.lines.find((l: Data) => l.item.id === itemId);
  await c.refused('MORE_THAN_ORDERED', () => store('POST', '/inventory/purchases', { supplierId: c.storeSupplierId, purchaseOrderId: po.id, supplierInvoiceNumber: 'APX/1190', invoiceDate: c.today, note: null, lines: [{ itemId: c.item['GLV-EXM'], purchaseOrderLineId: line(c.item['GLV-EXM']).id, batchNumber: 'GL2612', expiryDate: '2029-06-30', quantity: 41, unitCostMinor: 32_000 }] }));
  // Gloves and syringes come today; cannulas are still due, so the order is part received.
  await store('POST', '/inventory/purchases', {
    supplierId: c.storeSupplierId, purchaseOrderId: po.id, supplierInvoiceNumber: 'APX/1190', invoiceDate: c.today, note: 'Cannulas to follow',
    lines: [
      { itemId: c.item['GLV-EXM'], purchaseOrderLineId: line(c.item['GLV-EXM']).id, batchNumber: 'GL2612', expiryDate: '2029-06-30', quantity: 40, unitCostMinor: 32_000 },
      { itemId: c.item['SYR-5'], purchaseOrderLineId: line(c.item['SYR-5']).id, batchNumber: 'SY2611', expiryDate: '2030-10-31', quantity: 2000, unitCostMinor: 450 },
    ],
  });
  const gloves = await store('GET', `/inventory/items/${c.item['GLV-EXM']}`);
  const gloveBatch = gloves.batches.find((b: Data) => b.batchNumber === 'GL2612');
  await store('POST', '/inventory/vendor-returns', { supplierId: c.storeSupplierId, reason: 'DAMAGED', note: 'Two boxes torn and wet on arrival', lines: [{ batchId: gloveBatch.id, quantity: 2 }] });
  log(`store: ${po.poNumber} drafted, approved by the administrator, part received; 2 boxes returned damaged; approving a draft refused`);

  // ---- Insurance: payers, policies, pre-auth for the femur surgery, claim on the dengue bill ----
  const ins = (await desk('pandya', 'Hiral Pandya', 'Insurance desk executive', 'insurance_desk', '9725018834')).call;
  const insurer = await ins('POST', '/insurance/payers', { kind: 'INSURER', name: 'Star Health and Allied Insurance', code: 'STAR', contactName: 'Claims desk', phone: '18004252255', email: 'claims@star.example' });
  const tpa = await ins('POST', '/insurance/payers', { kind: 'TPA', name: 'Medi Assist TPA', code: 'MEDIASSIST', contactName: null, phone: null, email: null });
  await ins('POST', '/insurance/payers', { kind: 'SCHEME', name: 'PM-JAY (Ayushman Bharat)', code: 'PMJAY', contactName: null, phone: null, email: null });
  const year = c.today.slice(0, 4);
  const femurPolicy = await ins('POST', '/insurance/policies', { patientId: P(32).id, policyNumber: 'P/161112/01/2026/004512', insurerId: insurer.id, tpaId: tpa.id, memberId: 'MA-88213', sumInsuredMinor: c.rupees(500_000), validFrom: `${year}-04-01`, validTo: `${Number(year) + 1}-03-31`, relationship: 'SELF', primaryHolderName: null });
  const denguePolicy = await ins('POST', '/insurance/policies', { patientId: P(0).id, policyNumber: 'P/161112/01/2026/007731', insurerId: insurer.id, tpaId: null, memberId: null, sumInsuredMinor: c.rupees(300_000), validFrom: `${year}-01-01`, validTo: `${year}-12-31`, relationship: 'SELF', primaryHolderName: null });
  await c.refused('ABOVE_SUM_INSURED', () => ins('POST', '/insurance/preauths', { policyId: femurPolicy.id, admissionId: stay['femur'].id, diagnosis: 'Fracture neck of femur', plannedProcedure: 'Hemiarthroplasty', requestedMinor: c.rupees(900_000) }));
  let pa = await ins('POST', '/insurance/preauths', { policyId: femurPolicy.id, admissionId: stay['femur'].id, diagnosis: 'Fracture neck of right femur (S72.0)', plannedProcedure: 'Right hip cemented bipolar hemiarthroplasty', requestedMinor: c.rupees(185_000) });
  pa = await ins('POST', `/insurance/preauths/${pa.id}/status`, { version: pa.version, status: 'SUBMITTED', approvedMinor: null, payerReference: null, note: null });
  pa = await ins('POST', `/insurance/preauths/${pa.id}/status`, { version: pa.version, status: 'QUERY', approvedMinor: null, payerReference: null, note: 'Send the X-ray report and implant invoice' });
  pa = await ins('POST', `/insurance/preauths/${pa.id}/status`, { version: pa.version, status: 'SUBMITTED', approvedMinor: null, payerReference: null, note: 'X-ray report and implant quotation sent' });
  await ins('POST', `/insurance/preauths/${pa.id}/status`, { version: pa.version, status: 'PARTIALLY_APPROVED', approvedMinor: c.rupees(160_000), payerReference: 'MA/PA/2612/55120', note: 'Implant capped at ₹60,000' });
  const dengueBill = await c.admin('GET', `/ipd/admissions/${stay['dengue'].id}/bill`);
  const billId = dengueBill.billId ?? dengueBill.id;
  // Claim 90% of the final bill; the payer disallows a tenth of the claim.
  const claimable = Math.max(100, Math.round((dengueBill.totalMinor ?? 100_000) * 0.9));
  const disallowed = Math.round(claimable * 0.1);
  let claim = await ins('POST', '/insurance/claims', { billId, policyId: denguePolicy.id, preauthId: null, claimedMinor: claimable });
  claim = await ins('POST', `/insurance/claims/${claim.id}/status`, { version: claim.version, status: 'QUERY', note: 'Platelet count reports needed' });
  claim = await ins('POST', `/insurance/claims/${claim.id}/status`, { version: claim.version, status: 'SUBMITTED', note: 'Reports sent' });
  await ins('POST', `/insurance/claims/${claim.id}/settlement`, { version: claim.version, settledMinor: claimable - disallowed, tdsMinor: 0, disallowedMinor: disallowed, disallowanceReason: 'Non-medical items (kit, toiletries)', settledOn: c.today, settlementReference: 'NEFT UTR 612340987' });
  log('insurance: 3 payers, 2 policies, pre-auth partly approved after a query, 1 claim settled with a disallowance');

  // ---- Accounts: an expense ledger and a payment voucher ----
  const acc = (await desk('shethna', 'Alpesh Shethna', 'Accountant', 'accountant', '9824471209')).call;
  const chart = await acc('GET', '/accounts/chart');
  const group = (code: string) => chart.groups.find((g: Data) => g.code === code);
  const ledger = (code: string) => chart.groups.flatMap((g: Data) => g.ledgers).find((l: Data) => l.code === code);
  const power = await acc('POST', '/accounts/ledgers', { groupId: group('EXPENSES').id, code: 'POWER', name: 'Electricity', cashOrBank: false, openingBalanceMinor: 0 });
  await acc('POST', '/accounts/ledgers', { groupId: group('EXPENSES').id, code: 'HKSUP', name: 'Housekeeping supplies', cashOrBank: false, openingBalanceMinor: 0 });
  await c.refused('UNBALANCED_VOUCHER', () => acc('POST', '/accounts/vouchers', { type: 'PAYMENT', voucherDate: c.today, narration: 'Electricity bill', lines: [{ ledgerId: power.id, debitMinor: c.rupees(48_000), creditMinor: 0 }, { ledgerId: ledger('BANK').id, debitMinor: 0, creditMinor: c.rupees(40_000) }] }));
  await acc('POST', '/accounts/vouchers', { type: 'PAYMENT', voucherDate: c.today, narration: 'Torrent Power bill for November, paid by NEFT', lines: [{ ledgerId: power.id, debitMinor: c.rupees(48_250), creditMinor: 0, note: null }, { ledgerId: ledger('BANK').id, debitMinor: 0, creditMinor: c.rupees(48_250), note: 'UTR 612388410' }] });
  await acc('POST', '/accounts/vouchers', { type: 'CONTRA', voucherDate: c.today, narration: 'Cash deposited in bank', lines: [{ ledgerId: ledger('BANK').id, debitMinor: c.rupees(25_000), creditMinor: 0, note: null }, { ledgerId: ledger('CASH').id, debitMinor: 0, creditMinor: c.rupees(25_000), note: null }] });
  log('accounts: 2 expense ledgers, a payment and a contra voucher; an unbalanced voucher refused');

  // ---- HR: shifts, this week's ward roster, attendance, leave ----
  const hr = (await desk('mistry', 'Rupal Mistry', 'HR executive', 'hr', '9879305512')).call;
  const shift: Record<string, Data> = {};
  for (const [name, startTime, endTime] of [['Morning', '08:00', '14:00'], ['Evening', '14:00', '20:00'], ['Night', '20:00', '08:00']] as const) {
    shift[name] = await hr('POST', '/hr/shifts', { name, startTime, endTime });
  }
  const pattern: [string, string[]][] = [['thomas', ['Morning', 'Morning', 'Morning', 'Evening', 'Evening', 'Morning']], ['parmar', ['Evening', 'Evening', 'Night', 'Night', 'Morning', 'Morning', 'Evening']]];
  const entries = pattern.flatMap(([key, days]) => days.map((s, d) => ({ staffId: S(key).staffId, shiftId: shift[s].id, dutyDate: c.dayIn(d) })));
  await hr('PUT', '/hr/roster', { departmentId: dept['GENMED'], weekStart: c.today, entries });
  for (const [key, h] of [['thomas', 4], ['parmar', 3], ['solanki', 2]] as const) {
    await hr('POST', '/hr/attendance/check-in', { staffId: S(key).staffId, at: hoursAgo(h), note: null });
  }
  await c.refused('ALREADY_CHECKED_IN', () => hr('POST', '/hr/attendance/check-in', { staffId: S('thomas').staffId, at: null, note: null }));
  const types: Data[] = await hr('GET', '/hr/leave-types', undefined, 'pageSize=100');
  const casual = types.find((t) => t.code === 'CL') ?? (await hr('POST', '/hr/leave-types', { code: 'CL', name: 'Casual leave', yearlyQuota: 12, isPaid: true }));
  if (!types.some((t) => t.code === 'SL')) await hr('POST', '/hr/leave-types', { code: 'SL', name: 'Sick leave', yearlyQuota: 7, isPaid: true });
  const leave = await S('parmar').call('POST', '/hr/leave', { staffId: null, leaveTypeId: casual.id, fromDate: c.dayIn(10), toDate: c.dayIn(11), halfDay: false, reason: 'Family wedding in Rajkot' });
  await hr('POST', `/hr/leave/${leave.id}/approve`, { version: leave.version, note: 'Cover arranged with the evening pool' });
  await S('modi').call('POST', '/hr/leave', { staffId: null, leaveTypeId: casual.id, fromDate: c.dayIn(5), toDate: c.dayIn(5), halfDay: true, reason: 'Bank work' });
  log('HR: 3 shifts, ward roster for 2 nurses this week, 3 check-ins, 1 leave approved and 1 waiting');

  // ---- Diet: diet types and orders for the admitted patients ----
  const diet = (await desk('kothari', 'Nidhi Kothari', 'Dietitian', 'dietitian', '9825590143', 'OTHER')).call;
  const dt: Record<string, Data> = {};
  for (const [k, name, desc, charge] of [['normal', 'Normal hospital diet', 'Vegetarian Gujarati thali', 250], ['diabetic', 'Diabetic diet', '1800 kcal, no added sugar', 300], ['soft', 'Soft diet', 'Khichdi, dal, curd', 250], ['liquid', 'Clear liquids', 'Coconut water, soup, ORS', 150]] as const) {
    dt[k] = await diet('POST', '/diet/types', { name, description: desc, dailyChargeMinor: c.rupees(charge), serviceId: null });
  }
  const allMeals = ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'];
  await S('shah').call('POST', `/diet/admissions/${stay['femur'].id}/orders`, { dietTypeId: dt['soft'].id, texture: 'SOFT', restrictions: 'Low salt (COPD)', meals: allMeals, startAt: null, endAt: null, notes: 'Post-op day 0: start after 6 hours' });
  await S('patel').call('POST', `/diet/admissions/${stay['hyperemesis'].id}/orders`, { dietTypeId: dt['liquid'].id, texture: 'LIQUID', restrictions: 'Small sips; no spicy food', meals: allMeals, startAt: null, endAt: null, notes: null });
  await S('desai').call('POST', `/diet/admissions/${stay['gastro'].id}/orders`, { dietTypeId: dt['soft'].id, texture: 'SOFT', restrictions: 'No milk for 24 hours', meals: allMeals, startAt: null, endAt: null, notes: null });
  await S('joshi').call('POST', `/diet/admissions/${stay['angina'].id}/orders`, { dietTypeId: dt['diabetic'].id, texture: 'NORMAL', restrictions: 'Low fat, low salt', meals: allMeals, startAt: null, endAt: null, notes: null });
  log('diet: 4 diet types, orders for 4 admitted patients');

  // ---- Housekeeping: a spill, cleaned, checked and verified ----
  const hk = await desk('makwana', 'Savita Makwana', 'Housekeeping supervisor', 'housekeeping', '9638840217', 'OTHER');
  let job = await S('thomas').call('POST', '/housekeeping/requests', { bedId: null, area: 'Male ward corridor near nursing station', cleaningType: 'SPILL', priority: 'URGENT', note: 'IV fluid bottle broke' });
  job = await hk.call('POST', `/housekeeping/requests/${job.id}/assign`, { version: job.version, staffId: hk.staffId });
  job = await hk.call('POST', `/housekeeping/requests/${job.id}/start`, { version: job.version });
  const steps = ['Put up wet-floor sign', 'Absorb spill with spill kit', 'Disinfect area', 'Dispose waste in the right bin'];
  await c.refused('CHECKLIST_INCOMPLETE', () => hk.call('POST', `/housekeeping/requests/${job.id}/done`, { version: job.version, checked: steps.slice(0, 2), note: null }));
  job = await hk.call('POST', `/housekeeping/requests/${job.id}/done`, { version: job.version, checked: steps, note: null });
  await hk.call('POST', `/housekeeping/requests/${job.id}/verify`, { version: job.version });
  await S('solanki').call('POST', '/housekeeping/requests', { bedId: null, area: 'Casualty bay 2', cleaningType: 'ISOLATION', priority: 'ROUTINE', note: 'After a patient with suspected TB' });
  log('housekeeping: spill cleaned and verified (a half-ticked checklist refused), 1 isolation clean waiting');

  // ---- Assets: ICU equipment, maintenance schedule, a breakdown fixed ----
  const bio = (await desk('raval', 'Chirag Raval', 'Biomedical engineer', 'biomedical', '9909417736', 'TECHNICIAN')).call;
  const vent = await bio('POST', '/assets', { name: 'ICU ventilator', category: 'MEDICAL_EQUIPMENT', make: 'Draeger', model: 'Savina 300', serialNumber: 'ASCE-0412', departmentId: null, location: 'ICU bed 2', supplier: 'Draeger Medical India', purchaseDate: '2023-08-10', costPaise: c.rupees(1_450_000), salvagePaise: c.rupees(100_000), usefulLifeYears: 10, warrantyEndsOn: '2026-08-09', amcEndsOn: '2027-08-09' });
  const monitor = await bio('POST', '/assets', { name: 'Multipara monitor', category: 'MEDICAL_EQUIPMENT', make: 'Philips', model: 'IntelliVue MX450', serialNumber: 'PH-77120', departmentId: null, location: 'ICU bed 1', supplier: null, purchaseDate: '2024-01-15', costPaise: c.rupees(320_000), salvagePaise: 0, usefulLifeYears: 7, warrantyEndsOn: null, amcEndsOn: null });
  await bio('POST', '/assets', { name: 'Desktop computer, OPD reception', category: 'IT', make: 'Dell', model: 'OptiPlex 3000', serialNumber: 'DL-3H8K2', departmentId: null, location: 'Front desk', supplier: null, purchaseDate: '2025-02-01', costPaise: c.rupees(52_000), salvagePaise: 0, usefulLifeYears: 5, warrantyEndsOn: null, amcEndsOn: null });
  await bio('POST', `/assets/${vent.id}/pm-schedules`, { title: 'Quarterly preventive maintenance', frequencyDays: 90, nextDueOn: c.dayIn(12), checklist: ['Replace flow sensor', 'Check O2 cell', 'Leak test', 'Alarm test'] });
  let bd = await S('parmar').call('POST', '/assets/breakdowns', { assetId: monitor.id, description: 'SpO2 reading drops out every few minutes' });
  bd = await bio('POST', `/assets/breakdowns/${bd.id}/assign`, { version: bd.version, assignedTo: 'Chirag Raval (in-house)' });
  await bio('POST', `/assets/breakdowns/${bd.id}/resolve`, { version: bd.version, resolution: 'SpO2 extension cable replaced; tested on 3 patients', vendor: null, costPaise: c.rupees(1_800) });
  log('assets: 3 assets, a PM schedule on the ventilator, 1 monitor breakdown reported by a nurse and fixed');

  // ---- Ambulance: a vehicle, crew and a completed pickup ----
  const amb = (await desk('rabari', 'Vikram Rabari', 'Ambulance coordinator', 'ambulance_dispatch', '9714023369')).call;
  const van = await amb('POST', '/ambulance/vehicles', { registrationNo: 'GJ01 AB 1108', vehicleType: 'ALS', fitnessExpiresOn: '2027-05-31', insuranceExpiresOn: '2027-02-28', note: null });
  await amb('POST', '/ambulance/vehicles', { registrationNo: 'GJ01 CD 4410', vehicleType: 'BLS', fitnessExpiresOn: '2027-09-30', insuranceExpiresOn: '2027-03-31', note: null });
  const driver = await amb('POST', '/ambulance/crew', { staffId: null, fullName: 'Ramesh Bharwad', phone: '9726604412', role: 'DRIVER' });
  const medic = await amb('POST', '/ambulance/crew', { staffId: null, fullName: 'Ketan Solanki', phone: '9726604413', role: 'PARAMEDIC' });
  let trip = await amb('POST', '/ambulance/trips', { tripType: 'EMERGENCY_PICKUP', callerName: 'Mukesh Vaghela', callerPhone: '9724501899', pickupAddress: 'SG Highway near Iscon cross roads', dropToHospital: true, dropAddress: null, patientId: null, patientName: 'Road accident, male about 35', serviceId: null, chargeMinor: c.rupees(1_500), note: 'Two-wheeler skid' });
  trip = await amb('POST', `/ambulance/trips/${trip.id}/dispatch`, { version: trip.version, vehicleId: van.id, driverId: driver.id, attendantId: medic.id, odometerStartKm: 45_210 });
  trip = await amb('POST', `/ambulance/trips/${trip.id}/pickup`, { version: trip.version });
  await c.refused('INVALID_ODOMETER', () => amb('POST', `/ambulance/trips/${trip.id}/complete`, { version: trip.version, odometerEndKm: 45_000 }));
  await amb('POST', `/ambulance/trips/${trip.id}/complete`, { version: trip.version, odometerEndKm: 45_228 });
  await S('chauhan').call('POST', '/ambulance/trips', { tripType: 'DISCHARGE_DROP', callerName: 'Ward sister', callerPhone: '9537012458', pickupAddress: 'Sanjeevani Hospital', dropToHospital: false, dropAddress: 'Maninagar, Ahmedabad', patientId: P(0).id, patientName: null, serviceId: null, chargeMinor: c.rupees(800), note: null });
  log('ambulance: 2 vehicles, 2 crew, the RTA pickup completed, 1 discharge drop requested');

  // ---- Mortuary: chambers and one brought-dead body (unknown, medico-legal) ----
  const mort = (await desk('dabhi', 'Manoj Dabhi', 'Mortuary attendant', 'mortuary', '9638017745', 'OTHER')).call;
  const ch1 = await mort('POST', '/mortuary/chambers', { code: 'M-01', note: null });
  await mort('POST', '/mortuary/chambers', { code: 'M-02', note: null });
  await mort('POST', '/mortuary/chambers', { code: 'M-03', note: 'Compressor serviced in November' });
  await mort('POST', '/mortuary/cases', { patientId: null, unknownDescription: 'Unknown male, about 60, found near Kankaria lake; brought by 108', timeOfDeath: hoursAgo(9), causeOfDeath: null, source: 'BROUGHT_DEAD', isMlc: true, policeStation: 'Maninagar Police Station', firNumber: 'ADR 47/2026', emergencyCaseId: null, chamberId: ch1.id, postMortemRequested: true });
  log('mortuary: 3 chambers, 1 unidentified medico-legal body awaiting post-mortem');

  // ---- CRM: referral source, campaign, enquiry with follow-up, a complaint resolved ----
  const crm = (await desk('upadhyay', 'Tejal Upadhyay', 'Patient relations officer', 'crm', '9825637704')).call;
  const ref = await crm('POST', '/crm/referral-sources', { name: 'Dr. Ketan Bhavsar', kind: 'DOCTOR', phone: '9898012345', organisation: 'Bhavsar Clinic, Naranpura' });
  const camp = await crm('POST', '/crm/campaigns', { name: 'Free diabetes check-up camp', channel: 'CAMP', audience: 'Adults over 40, Maninagar', startsOn: c.dayIn(-3), endsOn: c.dayIn(4) });
  let lead = await crm('POST', '/crm/leads', { fullName: 'Hasmukh Parikh', phone: '9824055671', source: 'REFERRAL', interest: 'Knee replacement opinion', departmentId: dept['ORTHO'], campaignId: null, referralSourceId: ref.id, ownerId: null, nextFollowUpOn: c.dayIn(1), note: null });
  lead = await crm('POST', `/crm/leads/${lead.id}/status`, { version: lead.version, status: 'CONTACTED', lostReason: null, patientId: null });
  await crm('POST', '/crm/tasks', { leadId: lead.id, dueOn: c.dayIn(1), note: 'Call back with Dr. Shah’s OPD timings', ownerId: null });
  const lost = await crm('POST', '/crm/leads', { fullName: 'Rina Desai', phone: '9726611902', source: 'CAMPAIGN', interest: 'HbA1c test', departmentId: dept['GENMED'], campaignId: camp.id, referralSourceId: null, ownerId: null, nextFollowUpOn: null, note: null });
  await c.refused('VALIDATION_ERROR', () => crm('POST', `/crm/leads/${lost.id}/status`, { version: lost.version, status: 'LOST' }));
  await crm('POST', `/crm/leads/${lost.id}/status`, { version: lost.version, status: 'LOST', lostReason: 'Got the test done near home', patientId: null });
  let complaint = await crm('POST', '/crm/complaints', { patientId: P(23).id, complainantName: 'Farzana Pathan', complainantPhone: null, category: 'WAITING_TIME', severity: 'MEDIUM', description: 'Waited 50 minutes at the pharmacy counter for a prescription', assignedTo: null });
  complaint = await crm('POST', `/crm/complaints/${complaint.id}/status`, { version: complaint.version, status: 'IN_PROGRESS', resolution: null });
  await crm('POST', `/crm/complaints/${complaint.id}/status`, { version: complaint.version, status: 'RESOLVED', resolution: 'Second counter opened 10:00 to 13:00; apology call made' });
  log('CRM: 1 referral source, 1 camp, 2 enquiries (1 lost with reason), 1 complaint resolved');

  // ---- Quality: an incident with CAPA, an indicator, a hand-hygiene audit ----
  const qm = (await desk('jadeja', 'Dr. Prachi Jadeja', 'Quality manager', 'quality_manager', '9879221065')).call;
  const incident = await S('thomas').call('POST', '/quality/incidents', { type: 'FALL', severity: 'MILD', occurredAt: hoursAgo(20), location: 'Male ward, bed GM-04 washroom', patientId: P(32).id, description: 'Patient slipped on a wet washroom floor before surgery; bruise on the left elbow, no fracture on X-ray.', anonymous: false });
  await qm('PATCH', `/quality/incidents/${incident.id}`, { version: incident.version, status: 'UNDER_REVIEW' });
  await qm('POST', `/quality/incidents/${incident.id}/capas`, { action: 'Anti-skid mats in every ward washroom', owner: 'Savita Makwana (housekeeping)', dueOn: c.dayIn(7) });
  await S('modi').call('POST', '/quality/incidents', { type: 'NEAR_MISS', severity: 'NO_HARM', occurredAt: hoursAgo(30), location: 'Pharmacy', patientId: null, description: 'Look-alike vials of ceftriaxone and cefotaxime placed side by side; caught before dispensing.', anonymous: true });
  const hh = await qm('POST', '/quality/indicators', { code: 'HH-COMP', name: 'Hand hygiene compliance', numeratorDefinition: 'Hand hygiene opportunities complied with', denominatorDefinition: 'Hand hygiene opportunities observed', multiplier: 100, unit: '%', target: 90, direction: 'HIGHER_BETTER' });
  const prev = c.dayIn(-31).slice(0, 7);
  await qm('POST', `/quality/indicators/${hh.id}/values`, { month: prev, numerator: 172, denominator: 200, note: null });
  const checklist = await qm('POST', '/quality/checklists', { name: 'Hand hygiene audit (WHO 5 moments)', description: null, items: ['Before touching a patient', 'Before a clean or aseptic procedure', 'After body fluid exposure risk', 'After touching a patient', 'After touching patient surroundings'] });
  await qm('POST', '/quality/audits', { checklistId: checklist.id, departmentId: dept['GENMED'], auditDate: c.today, note: 'Observed morning round', responses: checklist.items.map((it: Data, i: number) => ({ itemId: it.id, result: i === 4 ? 'NO' : 'YES', note: i === 4 ? 'Missed by 2 of 6 staff' : null })) });
  log('quality: 2 incidents (1 under review with a CAPA), hand-hygiene indicator for last month, 1 audit');

  // ---- Patient portal: a link for the dengue patient, who opens it, adds his son and leaves feedback ----
  const front = S('chauhan').call;
  const link = await front('POST', '/portal/links', { patientId: P(0).id });
  const me = await c.admin('GET', `/patients/${P(0).id}`);
  const son = await c.admin('GET', `/patients/${P(2).id}`);
  const phone = c.browser('patient Ramesh Patel');
  await c.refused('DETAILS_DO_NOT_MATCH', () => phone('POST', '/public/portal/verify', { token: link.token, dateOfBirth: '1970-01-01', phoneLast4: P(0).phone.slice(-4) }));
  await phone('POST', '/public/portal/verify', { token: link.token, dateOfBirth: me.dateOfBirth, phoneLast4: P(0).phone.slice(-4) });
  const family = await phone('POST', '/public/portal/family', { mrn: son.mrn, dateOfBirth: son.dateOfBirth, relation: 'Son' });
  const pending: Data[] = await front('GET', '/portal/family-links', undefined, 'status=REQUESTED');
  const req = pending.find((f) => f.id === family.id) ?? pending[0];
  await front('POST', `/portal/family-links/${req.id}/approve`, { version: req.version, note: 'Verified with the son’s Aadhaar card at the desk (number not stored)' });
  await phone('POST', '/public/portal/feedback', { kind: 'FEEDBACK', category: 'NURSING', rating: 5, comment: 'Sister Mary and the night nurse were very caring during my dengue stay.' });
  await phone('POST', '/public/portal/feedback', { kind: 'COMPLAINT', category: 'BILLING', rating: 2, comment: 'The final bill took over an hour on discharge day.' });
  log('portal: link opened by the patient, family link to his son approved, 2 feedback entries');
};
