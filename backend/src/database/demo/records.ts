// Problem lists, antenatal care, dialysis and physiotherapy on the demo hospital's own patients.
import type { DemoStep } from './context.ts';

export const recordsDemo: DemoStep = async (c) => {
  const { S, P, log } = c;

  // ---- EMR problem lists: match each patient's history and visits ----
  const problems: [number, string, [string, string | null, string | null, string | null][]][] = [
    [0, 'mehta', [['Type 2 diabetes mellitus', 'E11', '2014-03-01', 'On metformin; HbA1c 7.8% last check'], ['Essential hypertension', 'I10', '2016-07-01', null], ['Dengue fever with thrombocytopenia', 'A91', c.dayIn(-5), 'Admitted and discharged, platelets recovered']]],
    [4, 'joshi', [['Coronary artery disease', 'I25.1', '2019-01-01', 'Inferior wall MI 2019'], ['Essential hypertension', 'I10', '2010-01-01', null]]],
    [12, 'mehta', [['Chronic kidney disease, stage 3', 'N18.3', '2021-05-01', 'eGFR 42; on haemodialysis twice a week since this year'], ['Anaemia of chronic disease', 'D63.8', '2022-01-01', null]]],
    [17, 'desai', [['Bronchial asthma', 'J45', '2020-01-01', 'Salbutamol inhaler as needed']]],
    [32, 'shah', [['COPD', 'J44.9', '2015-01-01', null], ['Fracture neck of right femur', 'S72.0', c.today, 'Operated: cemented bipolar hemiarthroplasty']]],
  ];
  let count = 0;
  for (const [i, doctor, list] of problems) {
    for (const [title, icd10Code, onsetDate, notes] of list) {
      const resolved = title.startsWith('Dengue');
      await S(doctor).call('POST', `/emr/patients/${P(i).id}/problems`, { title, icd10Code, onsetDate, notes, status: resolved ? 'RESOLVED' : 'ACTIVE', resolvedDate: resolved ? c.today : null });
      count++;
    }
  }
  // A duplicate added by mistake, then marked entered in error (never deleted).
  const dup = await S('mehta').call('POST', `/emr/patients/${P(0).id}/problems`, { title: 'Diabetes', icd10Code: null, onsetDate: null, notes: null });
  await S('mehta').call('POST', `/emr/patients/${P(0).id}/problems/${dup.id}/entered-in-error`, { version: dup.version, reason: 'Duplicate of type 2 diabetes mellitus' });
  log(`EMR: ${count} problems on 5 patients (1 resolved), 1 duplicate marked in error`);

  // ---- Antenatal care: the hyperemesis patient (P13) and one more ----
  const patel = S('patel').call;
  const lmp = c.dayIn(-70); // 10 weeks, as in her admission reason
  const preg = await patel('POST', '/specialty/anc/pregnancies', { patientId: P(13).id, lmp, edd: null, gravida: 2, para: 1, living: 1, abortions: 0, riskFlags: ['ANAEMIA'], note: 'Admitted with hyperemesis at 10 weeks' });
  await patel('POST', `/specialty/anc/pregnancies/${preg.id}/visits`, { visitDate: c.dayIn(-14), bpSystolic: 110, bpDiastolic: 70, weightKg: 54.5, fundalHeightCm: null, fetalHeartRate: null, presentation: null, oedema: 'NONE', note: 'Dating scan: single live intrauterine pregnancy' });
  await c.refused('PREGNANCY_ONGOING', () => patel('POST', '/specialty/anc/pregnancies', { patientId: P(13).id, lmp, edd: null, gravida: 2, para: 1, living: 1, abortions: 0, riskFlags: [], note: null }));
  await c.refused('NOT_FEMALE', () => patel('POST', '/specialty/anc/pregnancies', { patientId: P(0).id, lmp, edd: null, gravida: 1, para: 0, living: 0, abortions: 0, riskFlags: [], note: null }));
  const late = await patel('POST', '/specialty/anc/pregnancies', { patientId: P(21).id, lmp: c.dayIn(-196), edd: null, gravida: 1, para: 0, living: 0, abortions: 0, riskFlags: ['HYPERTENSION'], note: 'Primigravida, booked at 12 weeks' });
  for (const [ago, sys, dia, wt, fh, fhr] of [[84, 118, 76, 58, 16, 150], [56, 126, 82, 60.5, 20, 146], [28, 134, 86, 62, 24, 144], [0, 146, 94, 63.5, 27, 140]] as const) {
    await patel('POST', `/specialty/anc/pregnancies/${late.id}/visits`, { visitDate: c.dayIn(-ago), bpSystolic: sys, bpDiastolic: dia, weightKg: wt, fundalHeightCm: fh, fetalHeartRate: fhr, presentation: ago === 0 ? 'CEPHALIC' : 'NOT_DETERMINED', oedema: ago === 0 ? 'MILD' : 'NONE', note: ago === 0 ? 'BP raised: urine protein and PIH profile sent' : null });
  }
  log('antenatal: 2 pregnancies (one with a high-BP visit flagged), 5 visits; second pregnancy and a male patient refused');

  // ---- Dialysis: the CKD patient (P12), three sessions this week ----
  const nurse = S('parmar');
  for (const [ago, pre, post, removed] of [[5, 64.8, 62.6, 2200], [3, 65.1, 62.9, 2200], [1, 65.4, 63.0, 2400]] as const) {
    await nurse.call('POST', '/specialty/dialysis/sessions', { patientId: P(12).id, sessionDate: c.dayIn(-ago), machine: 'Fresenius 4008S #2', accessType: 'AV_FISTULA', preWeightKg: pre, postWeightKg: post, preBpSystolic: 152, preBpDiastolic: 88, postBpSystolic: 134, postBpDiastolic: 80, ufGoalMl: removed, ufRemovedMl: removed, durationMinutes: 240, heparinUnits: 5000, complications: ago === 3 ? 'Cramps in the last 30 minutes, settled with saline' : null, nurseId: null, note: null });
  }
  await c.refused('INVALID_DATE', () => nurse.call('POST', '/specialty/dialysis/sessions', { patientId: P(12).id, sessionDate: c.dayIn(2), accessType: 'AV_FISTULA', preWeightKg: 65 }));
  log('dialysis: 3 sessions for the CKD patient');

  // ---- Physiotherapy: knee osteoarthritis (P15) and the femur patient after surgery ----
  const shah = S('shah').call;
  const knee = await shah('POST', '/specialty/physio/plans', { patientId: P(15).id, startDate: c.dayIn(-6), diagnosis: 'Osteoarthritis of both knees', goals: 'Pain under 3/10; climb stairs without support', frequency: '3 a week', plannedSessions: 12, note: null });
  for (const [ago, before, after] of [[6, 7, 5], [4, 6, 4], [2, 5, 3]] as const) {
    await shah('POST', `/specialty/physio/plans/${knee.id}/sessions`, { sessionDate: c.dayIn(-ago), modalities: 'TENS 15 min, hot pack', exercises: 'Quadriceps sets, straight leg raises, terminal knee extension', painBefore: before, painAfter: after, note: null });
  }
  await shah('POST', '/specialty/physio/plans', { patientId: P(32).id, startDate: c.today, diagnosis: 'After right hip hemiarthroplasty', goals: 'Walk with a walker by day 3; posterior hip precautions', frequency: 'Daily while admitted', plannedSessions: 5, note: 'No adduction past midline, no flexion beyond 90 degrees' });
  log('physiotherapy: 2 plans, 3 sessions');
};
