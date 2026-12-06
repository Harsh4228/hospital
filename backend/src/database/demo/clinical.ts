// ICU, operation theatre, nursing, MLC, CSSD and pharmacy extras, all on the demo hospital's own
// patients and admissions: the femur fracture is operated on with a CSSD-sterilised set, the ICU
// patients are charted hourly, the RTA head injury is a medico-legal case, and so on.
import type { DemoStep, Data } from './context.ts';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

export const clinicalDemo: DemoStep = async (c) => {
  const { S, P, stay, log, dept } = c;

  // ---- CSSD: instrument sets, a passed load and a failed one, issue to OT ----
  const cssdTech = await c.addStaff({ key: 'cssd', fullName: 'Sunil Parekh', staffType: 'TECHNICIAN', designation: 'CSSD technician', dept: null, roles: ['cssd'], qualifications: 'Diploma in CSSD technology', phone: '9725501842', email: 'sunil.parekh@sanjeevani.example' });
  const cssd = cssdTech.call;
  const SETS = [
    ['ORTHO-HIP', 'Hip arthroplasty set', 'ORTHO', [['Bone holding forceps', 2], ['Hohmann retractor', 4], ['Femoral rasp set', 1], ['Bone saw blade', 2]]],
    ['LAP-01', 'Laparotomy set', null, [['Artery forceps', 12], ['Mayo scissors', 2], ['Needle holder', 2], ['Abdominal retractor', 2]]],
    ['LSCS-01', 'Caesarean section set', 'GYN', [['Green-Armytage forceps', 6], ['Doyen retractor', 1], ['Needle holder', 2]]],
    ['DRESS-01', 'Dressing set', null, [['Dissecting forceps', 2], ['Scissors', 1], ['Gallipot', 2]]],
    ['DRESS-02', 'Dressing set', null, [['Dissecting forceps', 2], ['Scissors', 1], ['Gallipot', 2]]],
    ['SUTURE-01', 'Suturing set (casualty)', 'EMERG', [['Needle holder', 1], ['Toothed forceps', 1], ['Suture scissors', 1]]],
  ] as const;
  const set: Record<string, Data> = {};
  for (const [code, name, d, contents] of SETS) {
    set[code] = await cssd('POST', '/cssd/sets', { code, name, departmentId: d ? dept[d] : null, sterileDays: 30, contents: contents.map(([n, q]) => ({ name: n, quantity: q })) });
  }
  // Load 1 passes both indicators: these sets become sterile.
  let good = await cssd('POST', '/cssd/cycles', { sterilizerName: 'Autoclave 1 (Steam)', loadNumber: 'A1-0412', method: 'STEAM', startedAt: hoursAgo(5), setIds: ['ORTHO-HIP', 'LAP-01', 'LSCS-01', 'DRESS-01'].map((k) => set[k].id), note: 'Morning load' });
  good = await cssd('POST', `/cssd/cycles/${good.id}/results`, { version: good.version, chemicalResult: 'PASS', biologicalResult: 'PASS', endedAt: hoursAgo(4) });
  // Load 2: chemical pass, so sets go out, then the biological indicator fails: the load is recalled.
  let bad = await cssd('POST', '/cssd/cycles', { sterilizerName: 'Autoclave 2 (Steam)', loadNumber: 'A2-0198', method: 'STEAM', startedAt: hoursAgo(30), setIds: [set['DRESS-02'].id, set['SUTURE-01'].id], note: null });
  bad = await cssd('POST', `/cssd/cycles/${bad.id}/results`, { version: bad.version, chemicalResult: 'PASS', endedAt: hoursAgo(29) });
  let suture = await cssd('GET', `/cssd/sets/${set['SUTURE-01'].id}`);
  suture = await cssd('POST', `/cssd/sets/${suture.id}/issue`, { version: suture.version, departmentId: dept['EMERG'], note: 'Casualty' });
  bad = await cssd('GET', `/cssd/cycles/${bad.id}`);
  await cssd('POST', `/cssd/cycles/${bad.id}/results`, { version: bad.version, biologicalResult: 'FAIL', note: 'Biological indicator grew at 24 h: load recalled' });
  // The hip set goes to theatre for the femur operation below.
  let hipSet = await cssd('GET', `/cssd/sets/${set['ORTHO-HIP'].id}`);
  hipSet = await cssd('POST', `/cssd/sets/${hipSet.id}/issue`, { version: hipSet.version, departmentId: dept['ORTHO'], note: 'For OT: hemiarthroplasty' });
  let dressing = await cssd('GET', `/cssd/sets/${set['DRESS-01'].id}`);
  dressing = await cssd('POST', `/cssd/sets/${dressing.id}/issue`, { version: dressing.version, departmentId: dept['GENMED'], note: null });
  await cssd('POST', `/cssd/sets/${dressing.id}/return`, { version: dressing.version, note: 'Used for a dressing in the male ward' });
  log(`CSSD: ${SETS.length} sets, 2 cycles (1 passed, 1 failed and recalled with a set still in casualty), hip set issued to OT, 1 set returned dirty`);

  // ---- Operation theatre: the femur patient's hemiarthroplasty, done today; two more booked ----
  const otAdmin = c.admin;
  const t1 = await otAdmin('POST', '/ot/theatres', { code: 'OT-1', name: 'Main theatre (orthopaedics)', isActive: true });
  const t2 = await otAdmin('POST', '/ot/theatres', { code: 'OT-2', name: 'Theatre 2 (general and gynaecology)', isActive: true });
  await otAdmin('POST', '/ot/theatres', { code: 'OT-3', name: 'Minor theatre', isActive: true });
  const anaesthetist = await c.addStaff({ key: 'kulkarni', fullName: 'Dr. Aditi Kulkarni', staffType: 'DOCTOR', designation: 'Consultant Anaesthetist', dept: null, specialty: 'Anaesthesiology', roles: ['doctor'], qualifications: 'MBBS, MD (Anaesthesia)', reg: 'G-27118', phone: '9879012364', email: 'aditi.kulkarni@sanjeevani.example' });
  const shah = S('shah');
  const femurPatient = P(32);
  // Booked as an emergency (it starts now, so it is not "in the past"), then run through the checklist.
  let hemi = await shah.call('POST', '/ot/surgeries', {
    patientId: femurPatient.id, admissionId: stay['femur'].id, theatreId: t1.id, surgeonId: shah.staffId, anaesthetistId: anaesthetist.staffId,
    procedureName: 'Right hip hemiarthroplasty (cemented bipolar)', anaesthesiaType: 'SPINAL', priority: 'EMERGENCY', plannedStart: new Date().toISOString(), plannedMinutes: 120,
  });
  const tick = async (keys: string[], who: typeof shah.call) => {
    for (const item of keys) hemi = await who('POST', `/ot/surgeries/${hemi.id}/checklist`, { version: hemi.version, item, done: true });
  };
  const nurse = S('thomas').call;
  await c.refused('CHECKLIST_ORDER', () => nurse('POST', `/ot/surgeries/${hemi.id}/checklist`, { version: hemi.version, item: 'team_introduced', done: true }));
  await tick(['identity_confirmed', 'site_marked', 'anaesthesia_check', 'oximeter_on', 'allergy_known', 'airway_risk', 'blood_loss_risk'], nurse);
  await c.refused('CHECKLIST_INCOMPLETE', () => shah.call('POST', `/ot/surgeries/${hemi.id}/status`, { version: hemi.version, status: 'IN_PROGRESS' }));
  await tick(['team_introduced', 'patient_confirmed', 'antibiotic_given', 'critical_events_reviewed', 'sterility_confirmed', 'imaging_displayed'], nurse);
  hemi = await shah.call('POST', `/ot/surgeries/${hemi.id}/status`, { version: hemi.version, status: 'IN_PROGRESS' });
  hemi = await shah.call('PUT', `/ot/surgeries/${hemi.id}/notes`, {
    version: hemi.version,
    findings: 'Displaced subcapital fracture neck of right femur. Femoral head 46 mm.',
    procedureDone: 'Posterior approach. Femoral head excised, canal prepared, cemented bipolar prosthesis 46 mm inserted. Hip stable through full range. Closed in layers over a drain.',
    implants: 'Cemented bipolar hemiarthroplasty, head 46 mm, stem size 3 (batch BP-2611)',
    bloodLossMl: 350, complications: 'None', asaGrade: 3, airway: 'Not applicable (spinal)',
    anaesthesiaDrugs: 'Bupivacaine heavy 0.5% 3 mL intrathecal; teicoplanin 400 mg IV before incision (penicillin anaphylaxis)',
    anaesthesiaStart: hoursAgo(0.1), anaesthesiaEnd: new Date().toISOString(),
  });
  await c.refused('CHECKLIST_INCOMPLETE', () => shah.call('POST', `/ot/surgeries/${hemi.id}/status`, { version: hemi.version, status: 'COMPLETED' }));
  await tick(['procedure_recorded', 'counts_correct', 'specimen_labelled', 'equipment_problems', 'recovery_concerns'], nurse);
  hemi = await shah.call('POST', `/ot/surgeries/${hemi.id}/status`, { version: hemi.version, status: 'COMPLETED' });
  await shah.call('POST', `/ot/surgeries/${hemi.id}/addenda`, { note: 'Post-op X-ray: prosthesis well seated. Drain 80 mL at 6 hours.' });
  // Tomorrow: an elective laparoscopic cholecystectomy and a caesarean booked, one later cancelled.
  const lap = await S('mehta').call('POST', '/ot/surgeries', { patientId: P(20).id, admissionId: null, theatreId: t2.id, surgeonId: S('mehta').staffId, anaesthetistId: anaesthetist.staffId, procedureName: 'Upper GI endoscopy under sedation', anaesthesiaType: 'SEDATION', priority: 'ELECTIVE', plannedStart: inHours(24), plannedMinutes: 45 });
  const lscs = await S('patel').call('POST', '/ot/surgeries', { patientId: P(9).id, admissionId: null, theatreId: t2.id, surgeonId: S('patel').staffId, anaesthetistId: anaesthetist.staffId, procedureName: 'Diagnostic hysteroscopy', anaesthesiaType: 'GENERAL', priority: 'ELECTIVE', plannedStart: inHours(26), plannedMinutes: 60 });
  await c.refused('THEATRE_BUSY', () => S('shah').call('POST', '/ot/surgeries', { patientId: P(15).id, admissionId: null, theatreId: t2.id, surgeonId: S('shah').staffId, anaesthetistId: null, procedureName: 'Knee arthroscopy', anaesthesiaType: 'SPINAL', priority: 'ELECTIVE', plannedStart: inHours(24.25), plannedMinutes: 60 }));
  await S('shah').call('POST', '/ot/surgeries', { patientId: P(15).id, admissionId: null, theatreId: t1.id, surgeonId: S('shah').staffId, anaesthetistId: anaesthetist.staffId, procedureName: 'Right knee arthroscopy and debridement', anaesthesiaType: 'SPINAL', priority: 'ELECTIVE', plannedStart: inHours(48), plannedMinutes: 90 });
  await S('patel').call('POST', `/ot/surgeries/${lscs.id}/status`, { version: lscs.version, status: 'CANCELLED', reason: 'Patient has a fever; postponed by a week' });
  log(`OT: 3 theatres, femur hemiarthroplasty ${hemi.surgeryNumber} completed with full WHO checklist and notes; ${lap.surgeryNumber} and 1 more booked, 1 cancelled`);

  // ---- ICU: hourly flowsheet for the two ICU patients ----
  const icuNurse = S('parmar').call;
  const angina = stay['angina'];
  for (let h = 6; h >= 1; h--) {
    await icuNurse('POST', `/icu/admissions/${angina.id}/flowsheet`, { recordedAt: hoursAgo(h), heartRate: 88 - h, systolic: 128 + h, diastolic: 78, spo2: 97, respRate: 18, temperatureC: 36.8, urineMl: 60 + h * 5, note: h === 6 ? 'Settled, no chest pain' : null });
  }
  const rta = stay['rta'];
  if (rta?.id) {
    // hours ago, pulse, systolic, diastolic, SpO2, resp rate, GCS, urine mL
    const readings: [number, number, number, number, number, number, number, number][] = [[6, 112, 98, 58, 92, 24, 10, 30], [5, 108, 102, 60, 94, 22, 10, 25], [4, 104, 106, 64, 95, 20, 11, 40], [3, 100, 110, 66, 96, 20, 12, 45], [2, 96, 114, 70, 97, 18, 13, 50], [1, 92, 118, 72, 98, 18, 13, 55]];
    for (const [h, hr, sys, dia, spo2, rr, gcs, urine] of readings) {
      const ventilated = h >= 5;
      await icuNurse('POST', `/icu/admissions/${rta.id}/flowsheet`, { recordedAt: hoursAgo(h), heartRate: hr, systolic: sys, diastolic: dia, spo2, respRate: rr, gcs, urineMl: urine, ventMode: ventilated ? 'SIMV' : null, fio2: ventilated ? 40 : null, peep: ventilated ? 5 : null, tidalVolumeMl: ventilated ? 450 : null, ventRate: ventilated ? 14 : null, note: h === 4 ? 'Extubated; on face mask' : null });
    }
    await c.refused('FUTURE_TIME', () => icuNurse('POST', `/icu/admissions/${rta.id}/flowsheet`, { recordedAt: inHours(2), heartRate: 90 }));
    const wrong = await icuNurse('POST', `/icu/admissions/${rta.id}/flowsheet`, { recordedAt: hoursAgo(0.5), heartRate: 190, note: null });
    await icuNurse('POST', `/icu/admissions/${rta.id}/flowsheet/${wrong.id}/entered-in-error`, { version: wrong.version, reason: 'Wrong patient: belonged to bed ICU-01' });
  }
  log('ICU: 6 hourly entries for the angina patient, 6 for the head injury (ventilated, then extubated; one entry marked in error)');

  // ---- Nursing: SBAR handovers and intake/output ----
  const thomas = S('thomas');
  const parmar = S('parmar');
  for (const key of ['femur', 'hyperemesis', 'gastro'] as const) {
    if (!stay[key]?.id) continue;
    const text = {
      femur: ['Post-op day 0 after right hip hemiarthroplasty.', 'Fall at home, fractured neck of femur; COPD; penicillin anaphylaxis.', 'Vitals stable, drain 80 mL, pain 3/10 on paracetamol.', 'Hourly drain check for 6 hours; keep abduction pillow; physio tomorrow.'],
      hyperemesis: ['Hyperemesis, 10 weeks pregnant.', 'Admitted with vomiting and dehydration.', 'Tolerating sips, no vomiting for 8 hours, urine output adequate.', 'Start soft diet tonight if no vomiting; strict intake/output.'],
      gastro: ['Child with gastroenteritis, day 1.', 'Some dehydration on arrival, now corrected.', 'Passing urine, taking ORS well, 2 loose stools this shift.', 'Continue ORS after each stool; weigh in the morning.'],
    }[key];
    const h = await thomas.call('POST', `/nursing/admissions/${stay[key].id}/handovers`, { receivedById: parmar.userId, situation: text[0], background: text[1], assessment: text[2], recommendation: text[3] });
    if (key !== 'gastro') await parmar.call('POST', `/nursing/handovers/${h.id}/acknowledge`, { version: h.version });
  }
  const io = async (key: string, entries: [number, 'INTAKE' | 'OUTPUT', string, number][]) => {
    for (const [h, kind, route, volumeMl] of entries) await parmar.call('POST', `/nursing/admissions/${stay[key].id}/intake-output`, { recordedAt: hoursAgo(h), kind, route, volumeMl, note: null });
  };
  await io('hyperemesis', [[8, 'INTAKE', 'IV', 500], [6, 'INTAKE', 'ORAL', 150], [5, 'OUTPUT', 'URINE', 300], [4, 'OUTPUT', 'VOMIT', 100], [2, 'INTAKE', 'ORAL', 200], [1, 'OUTPUT', 'URINE', 250]]);
  await io('gastro', [[7, 'INTAKE', 'ORAL', 120], [6, 'OUTPUT', 'STOOL', 80], [4, 'INTAKE', 'ORAL', 150], [3, 'OUTPUT', 'URINE', 90], [1, 'INTAKE', 'ORAL', 100]]);
  await io('femur', [[3, 'INTAKE', 'IV', 1000], [2, 'OUTPUT', 'DRAIN', 80], [1, 'OUTPUT', 'URINE', 350]]);
  const oops = await parmar.call('POST', `/nursing/admissions/${stay['femur'].id}/intake-output`, { recordedAt: hoursAgo(0.5), kind: 'OUTPUT', route: 'URINE', volumeMl: 3500, note: null });
  await parmar.call('POST', `/nursing/admissions/${stay['femur'].id}/intake-output/${oops.id}/entered-in-error`, { version: oops.version, reason: 'Extra zero: it was 350 mL' });
  log('nursing: 3 SBAR handovers (2 acknowledged, 1 waiting), intake/output charts for 3 patients, 1 entry marked in error');

  // ---- Emergency MLC: the RTA head injury and the dog bite ----
  const er = S('trivedi').call;
  const rtaCase = c.emergencyCases['rta'];
  await er('POST', `/emergency/cases/${rtaCase.id}/mlc`, { type: 'ROAD_ACCIDENT', reason: 'Road traffic accident with head injury', injuryDescription: '5 cm scalp laceration over the right parietal region; GCS 10 on arrival', broughtByName: 'Mukesh Vaghela', broughtByRelation: 'Brother', broughtByPhone: '9724501899' });
  const intimation = await er('POST', `/emergency/cases/${rtaCase.id}/mlc/intimations`, { policeStation: 'Satellite Police Station', officerName: 'PSI R. K. Jadeja', officerBadge: 'AHD-2241', intimatedAt: hoursAgo(5), mode: 'PHONE', referenceNumber: null });
  await er('PATCH', `/emergency/cases/${rtaCase.id}/mlc/intimations/${intimation.id}`, { version: intimation.version, referenceNumber: 'FIR 11191034260412' });
  await er('POST', `/emergency/cases/${c.emergencyCases['dogBite'].id}/mlc`, { type: 'OTHER', reason: 'Animal bite in a public place', injuryDescription: 'Category III bite wound, left calf', broughtByName: null, broughtByRelation: null, broughtByPhone: null });
  await c.refused('ALREADY_MLC', () => er('POST', `/emergency/cases/${rtaCase.id}/mlc`, { type: 'ROAD_ACCIDENT', reason: 'Again' }));
  log('MLC: 2 medico-legal cases, police intimated for the RTA with the FIR number added');

  // ---- Pharmacy extras: controlled drugs, supplier return, expiry ----
  const pharmacist = S('modi').call;
  for (const code of ['CEFTRI1G', 'AZI500', 'AMOX500'] as const) {
    const m = await pharmacist('GET', `/pharmacy/medicines/${c.medicine[code].id}`);
    await pharmacist('PATCH', `/pharmacy/medicines/${m.id}`, { version: m.version, schedule: 'H1' });
  }
  // A scheduled antibiotic sold on an outside prescription: needs the prescriber.
  const amoxBatch = await c.batchOf('AMOX500');
  await c.refused('PRESCRIBER_REQUIRED', () => pharmacist('POST', '/pharmacy/sales', { patientId: P(23).id, note: null, items: [{ medicineId: c.medicine['AMOX500'].id, batchId: amoxBatch, quantity: 10 }] }));
  await pharmacist('POST', '/pharmacy/sales', { patientId: P(23).id, note: 'Prescription from a clinic', prescriberName: 'Dr. Ketan Bhavsar', prescriberRegistrationNumber: 'G-24410', items: [{ medicineId: c.medicine['AMOX500'].id, batchId: amoxBatch, quantity: 10 }] });
  // Wastage of a broken vial needs a witness.
  const witness = S('thomas').userId;
  const ceftri = await c.batchOf('CEFTRI1G');
  await c.refused('WITNESS_REQUIRED', () => pharmacist('POST', '/pharmacy/adjustments', { medicineId: c.medicine['CEFTRI1G'].id, batchId: ceftri, kind: 'WASTAGE', reason: 'Vial broke', quantityChange: -1 }));
  await pharmacist('POST', '/pharmacy/adjustments', { medicineId: c.medicine['CEFTRI1G'].id, batchId: ceftri, kind: 'WASTAGE', reason: 'Vial dropped and broke while reconstituting', quantityChange: -1, witnessId: witness });
  // ORS stock expires this month: back to the supplier for credit.
  const orsBatch = await c.batchOf('ORS');
  await c.refused('NOT_NEAR_EXPIRY', async () => pharmacist('POST', '/pharmacy/supplier-returns', { supplierId: c.pharmaSupplierId, reason: 'Overstock', note: null, lines: [{ batchId: await c.batchOf('PCM500'), quantity: 10 }] }));
  const ret = await pharmacist('POST', '/pharmacy/supplier-returns', { supplierId: c.pharmaSupplierId, reason: 'Near expiry (Dec 2026)', note: null, lines: [{ batchId: orsBatch, quantity: 30 }] });
  await pharmacist('POST', `/pharmacy/supplier-returns/${ret.id}/send`, { version: ret.version });
  const sent = await pharmacist('GET', `/pharmacy/supplier-returns/${ret.id}`);
  await c.refused('CREDIT_OVER_VALUE', () => pharmacist('POST', `/pharmacy/supplier-returns/${ret.id}/credit`, { version: sent.version, creditAmountMinor: sent.totalMinor + 100, creditNoteNumber: 'SAPD/CN/0091' }));
  await pharmacist('POST', `/pharmacy/supplier-returns/${ret.id}/credit`, { version: sent.version, creditAmountMinor: sent.totalMinor, creditNoteNumber: 'SAPD/CN/0091' });
  log('pharmacy extras: 3 medicines marked Schedule H1, 1 controlled sale with prescriber, 1 witnessed wastage, ORS returned to the supplier and credited');
};
