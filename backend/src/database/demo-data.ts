// Fills a freshly wiped and seeded dev database with a realistic demo hospital, "Sanjeevani
// Multispeciality Hospital", Ahmedabad, by driving the RUNNING API over HTTP as the right staff
// member for each step. Every business rule, audit row, bill number, domain event and stock
// movement happens exactly as it would at the front desk. Never against production; run it once
// after `db:wipe` and `db:seed`, with the API up (`npm run dev`).
//
//   API_URL             default http://localhost:4100
//   ADMIN_EMAIL         default SEED_ADMIN_EMAIL; ADMIN_PASSWORD default SEED_ADMIN_PASSWORD
//   DEMO_USER_PASSWORD  the password every demo staff login ends with
//   DEMO_LOGINS_FILE    optional: also write the demo logins (email and role, no passwords) here
//
//   DEMO_USER_PASSWORD=... npm run db:demo-data
import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import type { DemoContext, NewStaff } from './demo/context.ts';
import { DEMO_STEPS } from './demo/steps.ts';

type Data = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const API = process.env['API_URL'] ?? 'http://localhost:4100';
const ADMIN_EMAIL = process.env['ADMIN_EMAIL'] ?? process.env['SEED_ADMIN_EMAIL'];
const ADMIN_PASSWORD = process.env['ADMIN_PASSWORD'] ?? process.env['SEED_ADMIN_PASSWORD'];
const USER_PASSWORD = process.env['DEMO_USER_PASSWORD'];
const LOGINS_FILE = process.env['DEMO_LOGINS_FILE'];

if (process.env['NODE_ENV'] === 'production') throw new Error('db:demo-data never runs in production.');
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (or SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD).');
if (!USER_PASSWORD) throw new Error('Set DEMO_USER_PASSWORD: the password the demo staff logins will use.');

// ---- HTTP -------------------------------------------------------------------

class ApiError extends Error {
  status: number;
  code: string | undefined;
  constructor(status: number, code: string | undefined, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Call = (method: string, path: string, body?: unknown, query?: string) => Promise<Data>;

// One browser per staff member: keeps its own cookies. Every POST carries an Idempotency-Key,
// as the web app's create hooks do. Returns the `data` of the response.
function browser(label: string): Call {
  const jar = new Map<string, string>();
  return async (method, path, body, query) => {
    const res = await fetch(`${API}/api/v1${path}${query ? `?${query}` : ''}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(method === 'POST' ? { 'Idempotency-Key': randomUUID() } : {}),
        Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const value = pair!.slice(i + 1);
      if (value) jar.set(pair!.slice(0, i).trim(), value);
      else jar.delete(pair!.slice(0, i).trim());
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) {
      throw new ApiError(res.status, json?.code, `${method} ${path} as ${label}: ${res.status} ${json?.code ?? ''} ${json?.message ?? ''} ${json?.details ? JSON.stringify(json.details) : ''}`);
    }
    return json?.data ?? json;
  };
}

// Runs a call that the API must refuse with `code`, to show the rule working.
async function refused(code: string, run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    if (error instanceof ApiError && error.code === code) return;
    throw error;
  }
  throw new Error(`Expected the API to refuse with ${code}`);
}

// Logs in; a first login with a temporary password changes it to `finalPassword`.
async function login(email: string, password: string, finalPassword: string): Promise<Call> {
  const call = browser(email);
  await call('POST', '/auth/login', { email, password });
  const me = await call('GET', '/auth/me');
  if (me.user.mustChangePassword) {
    if (password === finalPassword) {
      // The seeded admin: change it away and back, so it ends on the same password.
      const between = `Tmp${randomBytes(9).toString('base64url')}9a`;
      await call('POST', '/auth/change-password', { currentPassword: password, newPassword: between });
      await call('POST', '/auth/change-password', { currentPassword: between, newPassword: finalPassword });
    } else {
      await call('POST', '/auth/change-password', { currentPassword: password, newPassword: finalPassword });
    }
  }
  return call;
}

const log = (message: string) => console.log(`- ${message}`);
const rupees = (paise: number) => paise * 100;

// ---- Reference data ---------------------------------------------------------

const HOSPITAL = {
  name: 'Sanjeevani Multispeciality Hospital',
  legalName: 'Sanjeevani Healthcare Private Limited',
  addressLine1: '14, Shivranjani Cross Roads, Satellite Road',
  addressLine2: 'Opp. Jodhpur Gam BRTS',
  city: 'Ahmedabad',
  state: 'Gujarat',
  postalCode: '380015',
  country: 'IN',
  phone: '07940051200',
  email: 'care@sanjeevanihospital.example',
  website: 'https://sanjeevanihospital.example',
  taxNumber: '24AAKCS4821M1Z6',
  registrationNumber: 'AMC/CEA/2019/0412',
  hfrId: 'IN2410000412',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  sessionIdleMinutes: 30,
};

const DEPARTMENTS = [
  { code: 'GENMED', name: 'General Medicine', kind: 'CLINICAL' },
  { code: 'PAED', name: 'Paediatrics', kind: 'CLINICAL' },
  { code: 'ORTHO', name: 'Orthopaedics', kind: 'CLINICAL' },
  { code: 'GYN', name: 'Gynaecology', kind: 'CLINICAL' },
  { code: 'CARDIO', name: 'Cardiology', kind: 'CLINICAL' },
  { code: 'EMERG', name: 'Emergency', kind: 'CLINICAL' },
  { code: 'PATH', name: 'Pathology', kind: 'DIAGNOSTIC' },
  { code: 'PHARM', name: 'Pharmacy', kind: 'SUPPORT' },
] as const;

const TAXES = [
  { name: 'GST exempt (healthcare)', rateBasisPoints: 0 },
  { name: 'GST 5%', rateBasisPoints: 500 },
  { name: 'GST 12%', rateBasisPoints: 1200 },
  { name: 'GST 18%', rateBasisPoints: 1800 },
];

// Healthcare services are GST exempt (SAC 9993); certificates and copies are not.
const SERVICES = [
  { code: 'ECG', name: 'ECG (12 lead)', category: 'PROCEDURE', dept: 'CARDIO', price: 300, tax: 'GST exempt (healthcare)', hsnSac: '999316' },
  { code: 'ECHO', name: '2D Echocardiography', category: 'IMAGING', dept: 'CARDIO', price: 2200, tax: 'GST exempt (healthcare)', hsnSac: '999316' },
  { code: 'XR-CHEST', name: 'X-ray chest PA view', category: 'IMAGING', dept: null, price: 450, tax: 'GST exempt (healthcare)', hsnSac: '999316' },
  { code: 'XR-KNEE', name: 'X-ray knee AP/lateral', category: 'IMAGING', dept: 'ORTHO', price: 600, tax: 'GST exempt (healthcare)', hsnSac: '999316' },
  { code: 'USG-ABD', name: 'Ultrasound whole abdomen', category: 'IMAGING', dept: null, price: 1200, tax: 'GST exempt (healthcare)', hsnSac: '999316' },
  { code: 'USG-OBS', name: 'Obstetric ultrasound', category: 'IMAGING', dept: 'GYN', price: 1500, tax: 'GST exempt (healthcare)', hsnSac: '999316' },
  { code: 'DRESS-S', name: 'Dressing, small wound', category: 'PROCEDURE', dept: null, price: 200, tax: 'GST exempt (healthcare)', hsnSac: '999312' },
  { code: 'NEB', name: 'Nebulisation', category: 'NURSING', dept: null, price: 150, tax: 'GST exempt (healthcare)', hsnSac: '999312' },
  { code: 'POP-BK', name: 'Below-knee plaster cast', category: 'PROCEDURE', dept: 'ORTHO', price: 1800, tax: 'GST exempt (healthcare)', hsnSac: '999312' },
  { code: 'INJ-ADM', name: 'Injection administration', category: 'NURSING', dept: null, price: 100, tax: 'GST exempt (healthcare)', hsnSac: '999312' },
  { code: 'MED-CERT', name: 'Medical fitness certificate', category: 'OTHER', dept: null, price: 300, tax: 'GST 18%', hsnSac: '998599' },
  { code: 'REC-COPY', name: 'Copy of medical records', category: 'OTHER', dept: null, price: 250, tax: 'GST 18%', hsnSac: '998599' },
] as const;

type Range = { gender: 'MALE' | 'FEMALE'; normalLow: number; normalHigh: number };
type Param = { name: string; unit: string; dp: number; low: number | null; high: number | null; critLow?: number; critHigh?: number; ranges?: Range[] };
const LAB_TESTS: { code: string; name: string; price: number; sample: string; tat: number; params: Param[] }[] = [
  {
    code: 'CBC', name: 'Complete blood count (CBC)', price: 350, sample: 'BLOOD', tat: 4,
    params: [
      { name: 'Haemoglobin', unit: 'g/dL', dp: 1, low: 12, high: 17, critLow: 7, critHigh: 20, ranges: [{ gender: 'MALE', normalLow: 13, normalHigh: 17 }, { gender: 'FEMALE', normalLow: 12, normalHigh: 15 }] },
      { name: 'Total leucocyte count', unit: '10^3/µL', dp: 1, low: 4, high: 11, critLow: 2, critHigh: 30 },
      { name: 'Platelet count', unit: '10^3/µL', dp: 0, low: 150, high: 410, critLow: 20, critHigh: 1000 },
    ],
  },
  { code: 'FBS', name: 'Blood sugar, fasting', price: 80, sample: 'PLASMA', tat: 2, params: [{ name: 'Fasting glucose', unit: 'mg/dL', dp: 0, low: 70, high: 100, critLow: 40, critHigh: 400 }] },
  { code: 'HBA1C', name: 'HbA1c (glycated haemoglobin)', price: 550, sample: 'BLOOD', tat: 6, params: [{ name: 'HbA1c', unit: '%', dp: 1, low: 4, high: 5.6 }] },
  {
    code: 'LFT', name: 'Liver function test', price: 600, sample: 'SERUM', tat: 6,
    params: [
      { name: 'Total bilirubin', unit: 'mg/dL', dp: 1, low: 0.2, high: 1.2 },
      { name: 'SGPT (ALT)', unit: 'U/L', dp: 0, low: 7, high: 56 },
      { name: 'SGOT (AST)', unit: 'U/L', dp: 0, low: 10, high: 40 },
      { name: 'Alkaline phosphatase', unit: 'U/L', dp: 0, low: 44, high: 147 },
    ],
  },
  {
    code: 'KFT', name: 'Kidney function test', price: 550, sample: 'SERUM', tat: 6,
    params: [
      { name: 'Serum creatinine', unit: 'mg/dL', dp: 2, low: 0.6, high: 1.3, ranges: [{ gender: 'MALE', normalLow: 0.7, normalHigh: 1.3 }, { gender: 'FEMALE', normalLow: 0.6, normalHigh: 1.1 }] },
      { name: 'Blood urea', unit: 'mg/dL', dp: 0, low: 15, high: 40 },
      { name: 'Sodium', unit: 'mmol/L', dp: 0, low: 135, high: 145, critLow: 120, critHigh: 160 },
      { name: 'Potassium', unit: 'mmol/L', dp: 1, low: 3.5, high: 5.1, critLow: 2.5, critHigh: 6.5 },
    ],
  },
  {
    code: 'LIPID', name: 'Lipid profile', price: 650, sample: 'SERUM', tat: 6,
    params: [
      { name: 'Total cholesterol', unit: 'mg/dL', dp: 0, low: null, high: 200 },
      { name: 'Triglycerides', unit: 'mg/dL', dp: 0, low: null, high: 150 },
      { name: 'HDL cholesterol', unit: 'mg/dL', dp: 0, low: 40, high: null },
      { name: 'LDL cholesterol', unit: 'mg/dL', dp: 0, low: null, high: 100 },
    ],
  },
  { code: 'TSH', name: 'Thyroid stimulating hormone (TSH)', price: 400, sample: 'SERUM', tat: 8, params: [{ name: 'TSH', unit: 'µIU/mL', dp: 2, low: 0.4, high: 4 }] },
  { code: 'CRP', name: 'C-reactive protein (CRP)', price: 500, sample: 'SERUM', tat: 4, params: [{ name: 'CRP', unit: 'mg/L', dp: 1, low: null, high: 5 }] },
  { code: 'DENGUE', name: 'Dengue NS1 antigen', price: 600, sample: 'SERUM', tat: 4, params: [{ name: 'NS1 antigen index', unit: 'index', dp: 2, low: null, high: 0.9 }] },
];

// code, name, generic, category, form, strength, unit, MRP (rupees), GST %, reorder level
const MEDICINES = [
  ['PCM500', 'Paracetamol 500 mg', 'Paracetamol', 'Analgesic', 'TABLET', '500 mg', 'tablet', 2, 12, 200],
  ['AMOX500', 'Amoxicillin 500 mg', 'Amoxicillin', 'Antibiotic', 'CAPSULE', '500 mg', 'capsule', 9, 12, 100],
  ['AZI500', 'Azithromycin 500 mg', 'Azithromycin', 'Antibiotic', 'TABLET', '500 mg', 'tablet', 24, 12, 50],
  ['CET10', 'Cetirizine 10 mg', 'Cetirizine', 'Antihistamine', 'TABLET', '10 mg', 'tablet', 1.5, 12, 100],
  ['PAN40', 'Pantoprazole 40 mg', 'Pantoprazole', 'Antacid', 'TABLET', '40 mg', 'tablet', 6, 12, 100],
  ['MET500', 'Metformin 500 mg', 'Metformin', 'Antidiabetic', 'TABLET', '500 mg', 'tablet', 2.5, 12, 200],
  ['AML5', 'Amlodipine 5 mg', 'Amlodipine', 'Antihypertensive', 'TABLET', '5 mg', 'tablet', 3, 12, 100],
  ['ATOR10', 'Atorvastatin 10 mg', 'Atorvastatin', 'Lipid lowering', 'TABLET', '10 mg', 'tablet', 7, 12, 100],
  ['IBU400', 'Ibuprofen 400 mg', 'Ibuprofen', 'Analgesic', 'TABLET', '400 mg', 'tablet', 2.5, 12, 100],
  ['DICLO50', 'Diclofenac 50 mg', 'Diclofenac', 'Analgesic', 'TABLET', '50 mg', 'tablet', 2, 12, 100],
  ['ONDAN4', 'Ondansetron 4 mg', 'Ondansetron', 'Antiemetic', 'TABLET', '4 mg', 'tablet', 5, 12, 50],
  ['ORS', 'ORS powder 21.8 g', 'Oral rehydration salts', 'Electrolyte', 'POWDER', '21.8 g', 'sachet', 21, 12, 50],
  ['PCMSYR', 'Paracetamol syrup 250 mg/5 mL', 'Paracetamol', 'Analgesic', 'SYRUP', '250 mg/5 mL, 60 mL', 'bottle', 45, 12, 20],
  ['FEFOL', 'Ferrous sulphate + folic acid', 'Ferrous sulphate and folic acid', 'Haematinic', 'TABLET', '200 mg + 0.4 mg', 'tablet', 3, 12, 100],
  ['CEFTRI1G', 'Ceftriaxone 1 g injection', 'Ceftriaxone', 'Antibiotic', 'INJECTION', '1 g', 'vial', 65, 12, 20],
  ['NS500', 'Sodium chloride 0.9% 500 mL', 'Sodium chloride', 'IV fluid', 'INFUSION', '0.9%, 500 mL', 'bottle', 35, 12, 30],
  ['SALINH', 'Salbutamol inhaler 100 mcg', 'Salbutamol', 'Bronchodilator', 'INHALER', '100 mcg/dose', 'inhaler', 170, 12, 10],
  ['INSREG', 'Human insulin regular 40 IU/mL', 'Human insulin', 'Antidiabetic', 'INJECTION', '40 IU/mL, 10 mL', 'vial', 160, 5, 10],
  ['ASP75', 'Aspirin 75 mg', 'Aspirin', 'Antiplatelet', 'TABLET', '75 mg', 'tablet', 0.5, 12, 100],
  ['CLOP75', 'Clopidogrel 75 mg', 'Clopidogrel', 'Antiplatelet', 'TABLET', '75 mg', 'tablet', 5, 12, 50],
] as const;

// code, name, category, unit, reorder level, location code
const STORE_ITEMS = [
  ['GLV-EXM', 'Examination gloves, medium (box of 100)', 'CONSUMABLE', 'box', 20, 'MAIN-R1'],
  ['SYR-5', 'Disposable syringe 5 mL', 'CONSUMABLE', 'piece', 500, 'MAIN-R1'],
  ['GAUZE', 'Sterile gauze swabs 10 x 10 cm (pack of 10)', 'CONSUMABLE', 'pack', 100, 'MAIN-R1'],
  ['COTTON', 'Absorbent cotton roll 500 g', 'CONSUMABLE', 'roll', 20, 'MAIN-R1'],
  ['IV-SET', 'IV infusion set', 'CONSUMABLE', 'piece', 200, 'MAIN-R1'],
  ['CANN-20', 'IV cannula 20G', 'CONSUMABLE', 'piece', 200, 'MAIN-R1'],
  ['MASK-3P', 'Surgical mask, 3 ply', 'CONSUMABLE', 'piece', 500, 'MAIN'],
  ['BEDSHEET', 'Bed sheet, single, white', 'LINEN', 'piece', 50, 'LINEN'],
  ['GOWN-PT', 'Patient gown', 'LINEN', 'piece', 50, 'LINEN'],
  ['BP-APP', 'BP apparatus, aneroid', 'EQUIPMENT', 'piece', 2, 'MAIN'],
] as const;

const STAFF: { key: string; fullName: string; staffType: string; dept: string | null; designation: string; specialty?: string; qualifications: string; reg?: string; phone: string; email: string; roles: string[]; fees?: [number, number] }[] = [
  { key: 'mehta', fullName: 'Dr. Rajesh Mehta', staffType: 'DOCTOR', dept: 'GENMED', designation: 'Senior Consultant', specialty: 'Internal medicine', qualifications: 'MBBS, MD (Medicine)', reg: 'G-21458', phone: '9825041236', email: 'rajesh.mehta@sanjeevani.example', roles: ['doctor'], fees: [600, 400] },
  { key: 'desai', fullName: 'Dr. Anjali Desai', staffType: 'DOCTOR', dept: 'PAED', designation: 'Consultant', specialty: 'Paediatrics', qualifications: 'MBBS, MD (Paediatrics)', reg: 'G-28731', phone: '9824512870', email: 'anjali.desai@sanjeevani.example', roles: ['doctor'], fees: [600, 400] },
  { key: 'shah', fullName: 'Dr. Vikram Shah', staffType: 'DOCTOR', dept: 'ORTHO', designation: 'Consultant', specialty: 'Orthopaedics and joint replacement', qualifications: 'MBBS, MS (Orthopaedics)', reg: 'G-19876', phone: '9879034512', email: 'vikram.shah@sanjeevani.example', roles: ['doctor'], fees: [700, 500] },
  { key: 'patel', fullName: 'Dr. Neha Patel', staffType: 'DOCTOR', dept: 'GYN', designation: 'Consultant', specialty: 'Obstetrics and gynaecology', qualifications: 'MBBS, MS (OBG)', reg: 'G-30214', phone: '9898123476', email: 'neha.patel@sanjeevani.example', roles: ['doctor'], fees: [700, 500] },
  { key: 'joshi', fullName: 'Dr. Sameer Joshi', staffType: 'DOCTOR', dept: 'CARDIO', designation: 'Consultant Cardiologist', specialty: 'Cardiology', qualifications: 'MBBS, MD, DM (Cardiology)', reg: 'G-17652', phone: '9909876541', email: 'sameer.joshi@sanjeevani.example', roles: ['doctor'], fees: [1000, 700] },
  { key: 'trivedi', fullName: 'Dr. Kavita Trivedi', staffType: 'DOCTOR', dept: 'EMERG', designation: 'Emergency Physician', specialty: 'Emergency medicine', qualifications: 'MBBS, MD (Emergency Medicine)', reg: 'G-33408', phone: '9727045619', email: 'kavita.trivedi@sanjeevani.example', roles: ['doctor'] },
  { key: 'bhatt', fullName: 'Dr. Hemant Bhatt', staffType: 'DOCTOR', dept: 'PATH', designation: 'Consultant Pathologist', specialty: 'Pathology', qualifications: 'MBBS, MD (Pathology)', reg: 'G-15590', phone: '9426078123', email: 'hemant.bhatt@sanjeevani.example', roles: ['doctor', 'lab'] },
  { key: 'thomas', fullName: 'Mary Thomas', staffType: 'NURSE', dept: 'GENMED', designation: 'Ward sister', qualifications: 'B.Sc Nursing', reg: 'GNC-45120', phone: '9537012458', email: 'mary.thomas@sanjeevani.example', roles: ['nurse'] },
  { key: 'parmar', fullName: 'Pooja Parmar', staffType: 'NURSE', dept: 'GENMED', designation: 'Staff nurse', qualifications: 'GNM', reg: 'GNC-51877', phone: '9601245873', email: 'pooja.parmar@sanjeevani.example', roles: ['nurse'] },
  { key: 'solanki', fullName: 'Rekha Solanki', staffType: 'NURSE', dept: 'EMERG', designation: 'Staff nurse, casualty', qualifications: 'B.Sc Nursing', reg: 'GNC-49306', phone: '9574123690', email: 'rekha.solanki@sanjeevani.example', roles: ['nurse'] },
  { key: 'chauhan', fullName: 'Kiran Chauhan', staffType: 'ADMINISTRATIVE', dept: null, designation: 'Front office executive', qualifications: 'B.Com', phone: '9512345067', email: 'kiran.chauhan@sanjeevani.example', roles: ['front_desk'] },
  { key: 'rathod', fullName: 'Mehul Rathod', staffType: 'ADMINISTRATIVE', dept: null, designation: 'Admissions desk', qualifications: 'BBA', phone: '9687012349', email: 'mehul.rathod@sanjeevani.example', roles: ['front_desk'] },
  { key: 'vyas', fullName: 'Darshana Vyas', staffType: 'ADMINISTRATIVE', dept: null, designation: 'Cashier', qualifications: 'B.Com', phone: '9825567012', email: 'darshana.vyas@sanjeevani.example', roles: ['billing'] },
  { key: 'prajapati', fullName: 'Jignesh Prajapati', staffType: 'TECHNICIAN', dept: 'PATH', designation: 'Lab technician', qualifications: 'DMLT', phone: '9558034127', email: 'jignesh.prajapati@sanjeevani.example', roles: ['lab'] },
  { key: 'modi', fullName: 'Bhavesh Modi', staffType: 'PHARMACIST', dept: 'PHARM', designation: 'Chief pharmacist', qualifications: 'B.Pharm', reg: 'GSPC-23419', phone: '9714456230', email: 'bhavesh.modi@sanjeevani.example', roles: ['pharmacist'] },
  { key: 'thakor', fullName: 'Ramesh Thakor', staffType: 'OTHER', dept: null, designation: 'Store keeper', qualifications: 'HSC', phone: '9638521470', email: 'ramesh.thakor@sanjeevani.example', roles: ['store'] },
  { key: 'kapadia', fullName: 'Nirav Kapadia', staffType: 'ADMINISTRATIVE', dept: null, designation: 'Hospital administrator', qualifications: 'MBA (Hospital Administration)', phone: '9824098761', email: 'nirav.kapadia@sanjeevani.example', roles: ['management', 'billing'] },
];

const AREAS = [
  ['14, Shantinagar Society, Navrangpura', 'Ahmedabad', '380009'],
  ['B-202, Shivalik Residency, Maninagar', 'Ahmedabad', '380008'],
  ['C-45, Sun Aashiyana, Bopal', 'Ahmedabad', '380058'],
  ['7, Jayantilal Park, Satellite', 'Ahmedabad', '380015'],
  ['A-11, Vastrapur Lake View Flats, Vastrapur', 'Ahmedabad', '380015'],
  ['22, Pragati Society, Naranpura', 'Ahmedabad', '380013'],
  ['301, Shreeji Heights, Chandkheda', 'Ahmedabad', '382424'],
  ['9, Umiya Nagar, Ghatlodia', 'Ahmedabad', '380061'],
  ['56, Gokul Row Houses, Isanpur', 'Ahmedabad', '382443'],
  ['18, Pritam Nagar, Paldi', 'Ahmedabad', '380007'],
  ['D-604, Vishwas City, Gota', 'Ahmedabad', '382481'],
  ['12, Rajhans Society, Nikol', 'Ahmedabad', '382350'],
  ['40, Sonal Park, Vejalpur', 'Ahmedabad', '380051'],
  ['Plot 512/2, Sector 21', 'Gandhinagar', '382021'],
] as const;

// first, last, gender, date of birth
const PATIENTS = [
  ['Ramesh', 'Patel', 'MALE', '1968-04-12'], ['Sunita', 'Shah', 'FEMALE', '1975-09-23'], ['Arjun', 'Mehta', 'MALE', '1992-01-30'],
  ['Kavya', 'Desai', 'FEMALE', '2019-06-14'], ['Harshad', 'Joshi', 'MALE', '1955-11-02'], ['Meena', 'Rathod', 'FEMALE', '1982-03-18'],
  ['Vivaan', 'Trivedi', 'MALE', '2021-02-09'], ['Priya', 'Chauhan', 'FEMALE', '1996-07-27'], ['Mahesh', 'Solanki', 'MALE', '1971-12-05'],
  ['Jyoti', 'Parmar', 'FEMALE', '1989-10-11'], ['Dhruv', 'Vyas', 'MALE', '2001-05-21'], ['Hetal', 'Pandya', 'FEMALE', '1993-08-03'],
  ['Bharat', 'Thakkar', 'MALE', '1962-02-17'], ['Nisha', 'Bhatt', 'FEMALE', '1987-12-29'], ['Kishan', 'Prajapati', 'MALE', '1999-04-08'],
  ['Asha', 'Modi', 'FEMALE', '1958-06-25'], ['Yash', 'Kapadia', 'MALE', '2012-09-16'], ['Riya', 'Gandhi', 'FEMALE', '2016-03-22'],
  ['Pravin', 'Chaudhary', 'MALE', '1966-01-14'], ['Komal', 'Raval', 'FEMALE', '1994-11-30'], ['Sanjay', 'Dave', 'MALE', '1979-07-07'],
  ['Pooja', 'Agrawal', 'FEMALE', '1991-02-19'], ['Imran', 'Shaikh', 'MALE', '1984-10-26'], ['Farzana', 'Pathan', 'FEMALE', '1990-05-12'],
  ['Rohan', 'Nair', 'MALE', '1997-08-18'], ['Lakshmi', 'Iyer', 'FEMALE', '1960-04-04'], ['Gurpreet', 'Singh', 'MALE', '1977-09-09'],
  ['Anita', 'Sharma', 'FEMALE', '1983-01-25'], ['Deepak', 'Rana', 'MALE', '1973-06-30'], ['Bhavna', 'Soni', 'FEMALE', '1969-12-12'],
  ['Tushar', 'Panchal', 'MALE', '1995-03-03'], ['Ishita', 'Mistry', 'FEMALE', '2008-10-01'], ['Naresh', 'Makwana', 'MALE', '1950-08-15'],
  ['Geeta', 'Vaghela', 'FEMALE', '1978-05-05'], ['Aarav', 'Dabhi', 'MALE', '2023-01-11'], ['Jayesh', 'Barot', 'MALE', '1986-11-19'],
  ['Mitali', 'Jani', 'FEMALE', '1998-02-28'], ['Kalpesh', 'Suthar', 'MALE', '1981-04-16'], ['Rekha', 'Gohil', 'FEMALE', '1965-07-21'],
  ['Parth', 'Oza', 'MALE', '2003-12-24'],
] as const;
const MIDDLE: Record<string, string> = { Ramesh: 'Kantilal', Sunita: 'Rajesh', Harshad: 'Mohanlal', Bharat: 'Jayantilal', Asha: 'Dineshbhai', Naresh: 'Ambalal' };
const PHONE_PREFIX = ['98250', '99090', '97277', '94262', '90990', '76000', '63520', '88660', '95120', '70160'];

// Allergies and long-term conditions for some patients, by index in PATIENTS.
const HISTORY: Record<number, { blood: string; allergies?: [string, string, string, string][]; conditions?: [string, string, number][] }> = {
  0: { blood: 'B_POS', allergies: [['DRUG', 'Penicillin', 'Rash and itching', 'MODERATE']], conditions: [['Type 2 diabetes mellitus', 'E11', 2014], ['Essential hypertension', 'I10', 2016]] },
  1: { blood: 'O_POS', conditions: [['Hypothyroidism', 'E03.9', 2018]] },
  4: { blood: 'A_POS', allergies: [['DRUG', 'Sulfa drugs', 'Hives', 'SEVERE']], conditions: [['Coronary artery disease', 'I25.1', 2019], ['Essential hypertension', 'I10', 2010]] },
  5: { blood: 'AB_POS', allergies: [['FOOD', 'Peanuts', 'Lip swelling', 'MODERATE']] },
  8: { blood: 'B_NEG', conditions: [['Type 2 diabetes mellitus', 'E11', 2020]] },
  12: { blood: 'O_POS', allergies: [['DRUG', 'Aspirin', 'Wheezing', 'SEVERE']], conditions: [['Chronic kidney disease, stage 3', 'N18.3', 2021]] },
  15: { blood: 'A_NEG', conditions: [['Osteoarthritis of knee', 'M17', 2017]] },
  17: { blood: 'B_POS', allergies: [['OTHER', 'Dust mites', 'Sneezing, wheeze', 'MILD']], conditions: [['Bronchial asthma', 'J45', 2020]] },
  22: { blood: 'O_POS', allergies: [['DRUG', 'Diclofenac', 'Facial swelling', 'MODERATE']] },
  25: { blood: 'A_POS', conditions: [['Essential hypertension', 'I10', 2012]] },
  32: { blood: 'B_POS', allergies: [['DRUG', 'Penicillin', 'Anaphylaxis', 'SEVERE']], conditions: [['COPD', 'J44.9', 2015]] },
};

// ---- Helpers over the API ---------------------------------------------------

function dayIn(timezone: string, offsetDays: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now() + offsetDays * 86_400_000);
}
function hourIn(timezone: string) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(Date.now()));
}

async function main() {
  console.log(`Filling ${API} with demo data`);
  const admin = await login(ADMIN_EMAIL!, ADMIN_PASSWORD!, ADMIN_PASSWORD!);
  const existing = await admin('GET', '/patients', undefined, 'pageSize=1');
  if (existing.length > 0) {
    throw new Error('This database already has patients. Run `npm run db:wipe -- --yes` and `npm run db:seed` first.');
  }

  // ---- Hospital setup (admin) ----
  const current = await admin('GET', '/settings/hospital');
  await admin('PUT', '/settings/hospital', { ...HOSPITAL, version: current.version });
  const tz = HOSPITAL.timezone;
  const today = dayIn(tz, 0);
  log(`hospital settings: ${HOSPITAL.name}`);

  const dept: Record<string, string> = {};
  const knownDepts: Data[] = await admin('GET', '/settings/departments', undefined, 'pageSize=100');
  for (const d of DEPARTMENTS) {
    const found = knownDepts.find((k) => k.code === d.code || k.name === d.name);
    dept[d.code] = found ? found.id : (await admin('POST', '/settings/departments', d)).id;
  }
  log(`${DEPARTMENTS.length} departments`);

  const tax: Record<string, string> = {};
  const knownTaxes: Data[] = await admin('GET', '/settings/taxes');
  for (const t of TAXES) {
    const found = knownTaxes.find((k) => k.name === t.name);
    tax[t.name] = found ? found.id : (await admin('POST', '/settings/taxes', t)).id;
  }
  log(`${TAXES.length} tax rates`);

  const service: Record<string, string> = {};
  for (const s of SERVICES) {
    service[s.code] = (await admin('POST', '/settings/services', { code: s.code, name: s.name, category: s.category, departmentId: s.dept ? dept[s.dept] : null, priceMinor: rupees(s.price), taxId: tax[s.tax], hsnSac: s.hsnSac })).id;
  }
  log(`${SERVICES.length} services and tariffs`);

  // ---- Staff and logins ----
  const roles: Data[] = await admin('GET', '/roles');
  const roleId = (key: string) => roles.find((r) => r.key === key)!.id as string;
  const staff: Record<string, { staffId: string; userId: string; call: Call; name: string }> = {};
  const logins: string[] = [`${ADMIN_EMAIL}  Admin`];
  for (const s of STAFF) {
    let profile = await admin('POST', '/staff', {
      fullName: s.fullName, staffType: s.staffType, designation: s.designation, departmentId: s.dept ? dept[s.dept] : null,
      specialty: s.specialty ?? null, qualifications: s.qualifications, registrationNumber: s.reg ?? null, phone: s.phone, email: s.email, joinedOn: '2024-04-01',
    });
    const temporaryPassword = `${USER_PASSWORD}Tmp1`;
    profile = await admin('POST', `/staff/${profile.id}/account`, { email: s.email, roleIds: s.roles.map(roleId), temporaryPassword });
    if (s.fees) {
      profile = await admin('PUT', `/staff/${profile.id}/fees`, { fees: [{ visitType: 'NEW', feeMinor: rupees(s.fees[0]) }, { visitType: 'FOLLOW_UP', feeMinor: rupees(s.fees[1]) }], version: profile.version });
      // Every day of the week, Sunday included, so a demo can book on any day.
      const sessions = [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) => [
        { dayOfWeek, startTime: '09:30', endTime: '13:30', slotMinutes: 15, room: `OPD ${STAFF.indexOf(s) + 1}` },
        { dayOfWeek, startTime: '17:00', endTime: '20:00', slotMinutes: 15, room: `OPD ${STAFF.indexOf(s) + 1}` },
      ]);
      profile = await admin('PUT', `/staff/${profile.id}/schedule`, { sessions, version: profile.version });
    }
    const call = await login(s.email, temporaryPassword, USER_PASSWORD!);
    const userId = (await call('GET', '/auth/me')).user.id as string;
    staff[s.key] = { staffId: profile.id, userId, call, name: s.fullName };
    logins.push(`${s.email}  ${s.roles.map((r) => roles.find((x) => x.key === r)!.name).join(' + ')}  (${s.fullName}, ${s.designation})`);
  }
  log(`${STAFF.length} staff with logins`);
  const S = (key: string) => staff[key]!;
  const frontDesk = S('chauhan').call;
  const admissions = S('rathod').call;
  const cashier = S('vyas').call;
  const labTech = S('prajapati').call;
  const pathologist = S('bhatt').call;
  const pharmacist = S('modi').call;
  const storeKeeper = S('thakor').call;
  const manager = S('kapadia').call;

  // ---- Lab tests (lab) ----
  const labTest: Record<string, Data> = {};
  for (const t of LAB_TESTS) {
    const svc = await admin('POST', '/settings/services', { code: t.code, name: t.name, category: 'LAB_TEST', departmentId: dept['PATH'], priceMinor: rupees(t.price), taxId: tax['GST exempt (healthcare)'], hsnSac: '999316' });
    service[t.code] = svc.id;
    labTest[t.code] = await labTech('POST', '/lab/tests', {
      serviceId: svc.id, sampleType: t.sample, turnaroundHours: t.tat,
      parameters: t.params.map((p, position) => ({
        name: p.name, unit: p.unit, decimalPlaces: p.dp, defaultNormalLow: p.low, defaultNormalHigh: p.high,
        defaultCriticalLow: p.critLow ?? null, defaultCriticalHigh: p.critHigh ?? null, position,
        ranges: (p.ranges ?? []).map((r) => ({ ...r, minAgeMonths: 216, maxAgeMonths: 1440 })),
      })),
    });
  }
  log(`${LAB_TESTS.length} lab tests with reference ranges`);

  // ---- Wards, rooms, beds, tariffs (admin) ----
  const beds: Record<string, string> = {};
  const WARDS = [
    { code: 'GW-M', name: 'General ward (male)', floor: 'First floor', gender: 'MALE', type: 'GENERAL', rooms: [['GWM-A', 'Bay A', ['GM-01', 'GM-02', 'GM-03', 'GM-04', 'GM-05', 'GM-06']]] },
    { code: 'GW-F', name: 'General ward (female)', floor: 'First floor', gender: 'FEMALE', type: 'GENERAL', rooms: [['GWF-A', 'Bay A', ['GF-01', 'GF-02', 'GF-03', 'GF-04', 'GF-05', 'GF-06']]] },
    { code: 'PAED-W', name: 'Paediatric ward', floor: 'First floor', type: 'GENERAL', rooms: [['PW-A', 'Bay A', ['PD-01', 'PD-02', 'PD-03', 'PD-04']]] },
    { code: 'SPW', name: 'Semi-private ward', floor: 'Second floor', type: 'SEMI_PRIVATE', rooms: [['201', 'Room 201', ['201-A', '201-B']], ['202', 'Room 202', ['202-A', '202-B']]] },
    { code: 'PVT', name: 'Private rooms', floor: 'Third floor', type: 'PRIVATE', rooms: [['301', 'Room 301', ['301']], ['302', 'Room 302', ['302']], ['303', 'Room 303', ['303']], ['304', 'Room 304', ['304']]] },
    { code: 'ICU', name: 'Intensive care unit', floor: 'Ground floor', type: 'ICU', rooms: [['ICU-1', 'ICU hall', ['ICU-01', 'ICU-02', 'ICU-03', 'ICU-04', 'ICU-05']]] },
  ] as const;
  let bedCount = 0;
  for (const w of WARDS) {
    const ward = await admin('POST', '/beds/wards', { name: w.name, code: w.code, floor: w.floor, gender: 'gender' in w ? w.gender : null });
    for (const [code, name, codes] of w.rooms) {
      const room = await admin('POST', '/beds/rooms', { wardId: ward.id, name, code, roomType: w.type });
      for (const bed of codes) {
        beds[bed] = (await admin('POST', '/beds/beds', { roomId: room.id, code: bed, bedType: w.type })).id;
        bedCount += 1;
      }
    }
  }
  for (const [bedType, rate] of [['GENERAL', 1500], ['SEMI_PRIVATE', 2800], ['PRIVATE', 4500], ['ICU', 9000]] as const) {
    await admin('POST', '/beds/tariffs', { bedType, dailyRateMinor: rupees(rate), taxPercent: 0, effectiveFrom: '2026-04-01' });
  }
  log(`${WARDS.length} wards, ${bedCount} beds, 4 bed tariffs`);

  // ---- Pharmacy: medicines, suppliers, purchase with batches (pharmacist, store) ----
  const medicine: Record<string, Data> = {};
  for (const [code, name, genericName, category, form, strength, unit, mrp, taxPercent, reorderLevel] of MEDICINES) {
    medicine[code] = await pharmacist('POST', '/pharmacy/medicines', { code, name, genericName, category, form, strength, unit, priceMinor: Math.round(mrp * 100), taxPercent, reorderLevel });
  }
  const pharmaSupplier = await storeKeeper('POST', '/inventory/suppliers', {
    name: 'Shree Ambica Pharma Distributors', contactPerson: 'Ketan Amin', phone: '9825078341', email: 'orders@ambicapharma.example', gstin: '24AAFFS7712C1Z9',
    address: '23, Kalupur Medicine Market, Relief Road', city: 'Ahmedabad', state: 'Gujarat', postalCode: '380001', paymentTermsDays: 30, leadTimeDays: 1, notes: 'Pharmacy supplier; delivers twice a day.',
  });
  const purchaseLines = MEDICINES.map(([code, , , , , , , mrp], i) => ({
    medicineId: medicine[code].id,
    batchNumber: `${code.slice(0, 3)}${26100 + i * 7}`,
    expiryDate: code === 'ORS' ? '2026-12-31' : i % 3 === 0 ? '2028-03-31' : '2027-09-30',
    quantity: mrp > 50 ? 40 : mrp > 10 ? 150 : 600,
    unitCostMinor: Math.round(mrp * 100 * 0.68),
    mrpMinor: Math.round(mrp * 100),
  }));
  // Several small invoices rather than one: each receipt runs in one transaction, and a long one
  // can pass Prisma's 5 s transaction limit on a remote database.
  for (let i = 0; i < purchaseLines.length; i += 4) {
    await pharmacist('POST', '/pharmacy/purchases', { supplierId: pharmaSupplier.id, supplierInvoiceNumber: `SAPD/26-27/${1184 + i / 4}`, invoiceDate: today, note: 'Opening stock', lines: purchaseLines.slice(i, i + 4) });
  }
  const batchOf = async (code: string) => {
    const list: Data[] = await pharmacist('GET', '/pharmacy/batches', undefined, `medicineId=${medicine[code].id}&inStock=true`);
    return list[0].id as string;
  };
  log(`${MEDICINES.length} medicines, 1 supplier, ${Math.ceil(purchaseLines.length / 4)} purchases with ${purchaseLines.length} batches`);

  // ---- Store items and a goods receipt (store keeper) ----
  const locations: Data[] = await storeKeeper('GET', '/inventory/locations', undefined, 'pageSize=100');
  const storeSuppliers: Data[] = await storeKeeper('GET', '/inventory/suppliers', undefined, 'pageSize=100');
  const storeSupplier = storeSuppliers.find((s) => s.name === 'Apex Medical Supplies') ?? storeSuppliers.find((s) => s.id !== pharmaSupplier.id) ?? pharmaSupplier;
  const item: Record<string, string> = {};
  for (const [code, name, category, unit, reorderLevel, location] of STORE_ITEMS) {
    item[code] = (await storeKeeper('POST', '/inventory/items', { code, name, category, unit, reorderLevel, reorderQuantity: reorderLevel * 3, locationId: locations.find((l) => l.code === location)?.id ?? null, preferredSupplierId: storeSupplier.id })).id;
  }
  const COSTS: Record<string, number> = { 'GLV-EXM': 320, 'SYR-5': 4, GAUZE: 28, COTTON: 140, 'IV-SET': 18, 'CANN-20': 22, 'MASK-3P': 2, BEDSHEET: 260, 'GOWN-PT': 340, 'BP-APP': 1450 };
  const QTY: Record<string, number> = { 'GLV-EXM': 60, 'SYR-5': 2000, GAUZE: 400, COTTON: 60, 'IV-SET': 600, 'CANN-20': 500, 'MASK-3P': 3000, BEDSHEET: 120, 'GOWN-PT': 100, 'BP-APP': 6 };
  const storeLines = STORE_ITEMS.map(([code, , category]) => ({ itemId: item[code], batchNumber: category === 'CONSUMABLE' ? `L${code.replace(/-/g, '')}26` : null, expiryDate: category === 'CONSUMABLE' ? '2029-06-30' : null, quantity: QTY[code], unitCostMinor: rupees(COSTS[code]!), locationId: null }));
  for (let i = 0; i < storeLines.length; i += 4) {
    await storeKeeper('POST', '/inventory/purchases', { supplierId: storeSupplier.id, supplierInvoiceNumber: `AMS/INV/${88213 + i / 4}`, invoiceDate: today, note: 'Opening stock for the new financial half', lines: storeLines.slice(i, i + 4) });
  }
  log(`${STORE_ITEMS.length} store items, ${Math.ceil(storeLines.length / 4)} goods receipts`);

  // ---- Patients (front desk) ----
  const patients: { id: string; name: string; gender: string; version: number; phone: string }[] = [];
  for (const [i, [firstName, lastName, gender, dateOfBirth]] of PATIENTS.entries()) {
    const [addressLine1, city, postalCode] = AREAS[i % AREAS.length]!;
    const phone = `${PHONE_PREFIX[i % PHONE_PREFIX.length]}${String(10_000 + ((i * 7919) % 89_999)).padStart(5, '0')}`;
    const adult = Number(dateOfBirth.slice(0, 4)) < 2008;
    const p = await frontDesk('POST', '/patients', {
      firstName, middleName: MIDDLE[firstName] ?? null, lastName, gender, dateOfBirth, phone,
      email: adult && i % 3 === 0 ? `${firstName.toLowerCase()}.${lastName.toLowerCase()}@gmail.example` : null,
      addressLine1, city, state: 'Gujarat', postalCode,
      emergencyContact: i % 2 === 0 ? { name: adult ? `${PATIENTS[(i + 5) % PATIENTS.length]![0]} ${lastName}` : `Parent of ${firstName}`, relation: adult ? (gender === 'MALE' ? 'Wife' : 'Husband') : 'Father', phone: `${PHONE_PREFIX[(i + 3) % PHONE_PREFIX.length]}${String(20_000 + i * 311).padStart(5, '0')}` } : null,
      confirmNotDuplicate: true,
    });
    patients.push({ id: p.id, name: `${firstName} ${lastName}`, gender, version: p.version, phone });
  }
  const nurse = S('thomas').call;
  for (const [index, h] of Object.entries(HISTORY)) {
    const p = patients[Number(index)]!;
    const current = await nurse('GET', `/patients/${p.id}`);
    await nurse('PUT', `/patients/${p.id}/medical-history`, {
      bloodGroup: h.blood, noKnownAllergies: !h.allergies,
      allergies: (h.allergies ?? []).map(([kind, allergen, reaction, severity]) => ({ kind, allergen, reaction, severity })),
      conditions: (h.conditions ?? []).map(([description, icd10Code, year]) => ({ description, icd10Code, year, notes: null })),
      surgeries: Number(index) === 15 ? [{ description: 'Cataract surgery, right eye', icd10Code: null, year: 2022, notes: null }] : [],
      version: current.version,
    });
  }
  log(`${patients.length} patients, ${Object.keys(HISTORY).length} with recorded history and allergies`);
  const P = (i: number) => patients[i]!;

  // ---- OPD: walk-in queue, vitals, consultation, orders (front desk, nurse, doctors) ----
  type Visit = { patient: number; doctor: string; complaints: string; examination: string; diagnosis: string; advice: string; vitals: Data; medicines: [string, string, string, string, string | null][]; orders: string[]; followUp?: number; admit?: string };
  const VISITS: Visit[] = [
    { patient: 0, doctor: 'mehta', complaints: 'Fever with chills for 4 days, body ache, reduced appetite', examination: 'Febrile, mild dehydration. No rash. Chest clear.', diagnosis: 'Dengue fever, to confirm (A97.9)', advice: 'Plenty of oral fluids. Avoid NSAIDs. Admit for monitoring of platelets.', vitals: { systolic: 108, diastolic: 70, pulse: 104, temperatureC: 39.2, spo2: 97, respiratoryRate: 20, weightKg: 72 }, medicines: [['Paracetamol 500 mg', '1 tablet', '1-1-1', '5 days', 'After food, only if fever above 100 F']], orders: ['CBC', 'DENGUE'], admit: 'Dengue fever with falling platelets' },
    { patient: 1, doctor: 'mehta', complaints: 'Tiredness, weight gain, cold intolerance', examination: 'Dry skin, pulse 62/min. Thyroid not enlarged.', diagnosis: 'Hypothyroidism, follow-up (E03.9)', advice: 'Take thyroxine on an empty stomach. Repeat TSH in 6 weeks.', vitals: { systolic: 124, diastolic: 82, pulse: 62, temperatureC: 36.6, spo2: 99, weightKg: 68, heightCm: 156 }, medicines: [], orders: ['TSH', 'LIPID'], followUp: 42 },
    { patient: 8, doctor: 'mehta', complaints: 'Increased thirst and frequent urination; known diabetic, irregular with medicines', examination: 'BMI 29. Feet: sensation intact.', diagnosis: 'Type 2 diabetes mellitus, uncontrolled (E11.65)', advice: 'Diabetic diet, 30 minutes walk daily. Check sugars weekly.', vitals: { systolic: 138, diastolic: 88, pulse: 84, temperatureC: 36.8, spo2: 98, weightKg: 86, heightCm: 171 }, medicines: [['Metformin 500 mg', '1 tablet', '1-0-1', '30 days', 'With meals'], ['Atorvastatin 10 mg', '1 tablet', '0-0-1', '30 days', null]], orders: ['FBS', 'HBA1C', 'KFT'], followUp: 30 },
    { patient: 12, doctor: 'mehta', complaints: 'Swelling of feet, breathlessness on exertion', examination: 'Bilateral pedal oedema. BP raised.', diagnosis: 'Chronic kidney disease stage 3 with fluid overload (N18.3)', advice: 'Restrict salt and fluids to 1.5 L a day.', vitals: { systolic: 162, diastolic: 96, pulse: 90, temperatureC: 36.7, spo2: 95, weightKg: 70 }, medicines: [['Amlodipine 5 mg', '1 tablet', '1-0-0', '30 days', null]], orders: ['KFT', 'CBC'], followUp: 14 },
    { patient: 20, doctor: 'mehta', complaints: 'Burning in upper abdomen after meals for 2 weeks', examination: 'Epigastric tenderness, no guarding.', diagnosis: 'Acid peptic disease (K30)', advice: 'Small frequent meals. Avoid tea on an empty stomach.', vitals: { systolic: 122, diastolic: 80, pulse: 78, temperatureC: 36.9, spo2: 99, weightKg: 74 }, medicines: [['Pantoprazole 40 mg', '1 tablet', '1-0-0', '14 days', 'Before breakfast']], orders: [] },
    { patient: 3, doctor: 'desai', complaints: 'Fever and cough for 3 days', examination: 'Throat congested, chest clear.', diagnosis: 'Acute upper respiratory tract infection (J06.9)', advice: 'Steam inhalation, warm fluids. Return if breathing is fast.', vitals: { pulse: 118, temperatureC: 38.4, spo2: 98, respiratoryRate: 26, weightKg: 18 }, medicines: [['Paracetamol syrup 250 mg/5 mL', '5 mL', '1-1-1', '3 days', 'Only if fever']], orders: [] },
    { patient: 6, doctor: 'desai', complaints: 'Loose stools 6 times since yesterday, two vomits', examination: 'Some dehydration, alert, drinking eagerly.', diagnosis: 'Acute gastroenteritis with some dehydration (A09)', advice: 'ORS after every loose stool. Admit if not drinking.', vitals: { pulse: 132, temperatureC: 37.9, spo2: 99, respiratoryRate: 28, weightKg: 13 }, medicines: [['ORS powder 21.8 g', '1 sachet in 1 L water', 'after each stool', '3 days', null], ['Ondansetron 4 mg', 'half tablet', 'SOS', '2 days', 'For vomiting']], orders: [] },
    { patient: 17, doctor: 'desai', complaints: 'Wheezing at night, known asthmatic', examination: 'Bilateral wheeze, no distress.', diagnosis: 'Bronchial asthma, mild exacerbation (J45.901)', advice: 'Use inhaler with spacer. Avoid dust.', vitals: { pulse: 110, temperatureC: 37.0, spo2: 95, respiratoryRate: 28, weightKg: 26 }, medicines: [['Salbutamol inhaler 100 mcg', '2 puffs', 'SOS', '1 month', 'With spacer']], orders: [] },
    { patient: 15, doctor: 'shah', complaints: 'Pain in both knees while climbing stairs for 1 year', examination: 'Crepitus both knees, no effusion.', diagnosis: 'Primary osteoarthritis of both knees (M17.0)', advice: 'Quadriceps exercises, weight reduction. Avoid squatting.', vitals: { systolic: 140, diastolic: 86, pulse: 76, temperatureC: 36.7, spo2: 98, weightKg: 78, heightCm: 154 }, medicines: [['Paracetamol 500 mg', '1 tablet', '1-0-1', '10 days', 'After food']], orders: ['XR-KNEE'] },
    { patient: 14, doctor: 'shah', complaints: 'Twisted right ankle playing cricket yesterday', examination: 'Swelling over lateral malleolus, able to bear weight.', diagnosis: 'Sprain of right ankle (S93.4)', advice: 'Rest, ice, crepe bandage, elevation for 1 week.', vitals: { systolic: 118, diastolic: 76, pulse: 80, temperatureC: 36.8, spo2: 99, weightKg: 68 }, medicines: [['Ibuprofen 400 mg', '1 tablet', '1-0-1', '5 days', 'After food'], ['Pantoprazole 40 mg', '1 tablet', '1-0-0', '5 days', 'Before breakfast']], orders: [] },
    { patient: 11, doctor: 'patel', complaints: 'Missed period, 9 weeks; nausea in mornings', examination: 'Uterus bulky, vitals stable.', diagnosis: 'Intrauterine pregnancy, 9 weeks (Z34.0)', advice: 'Folic acid daily. Plenty of fluids. Obstetric scan at 12 weeks.', vitals: { systolic: 110, diastolic: 70, pulse: 82, temperatureC: 36.8, spo2: 99, weightKg: 56, heightCm: 158 }, medicines: [['Ferrous sulphate + folic acid', '1 tablet', '0-1-0', '30 days', 'After lunch']], orders: ['CBC', 'USG-OBS'], followUp: 21 },
    { patient: 9, doctor: 'patel', complaints: 'Heavy periods for 3 months, weakness', examination: 'Pallor present.', diagnosis: 'Menorrhagia with anaemia (N92.0)', advice: 'Iron-rich diet. Review with reports.', vitals: { systolic: 104, diastolic: 66, pulse: 96, temperatureC: 36.7, spo2: 98, weightKg: 59 }, medicines: [['Ferrous sulphate + folic acid', '1 tablet', '1-0-1', '30 days', 'After food']], orders: ['CBC', 'TSH', 'USG-ABD'], followUp: 10 },
    { patient: 4, doctor: 'joshi', complaints: 'Chest heaviness on walking for 10 days, relieved by rest', examination: 'Pulse regular. Heart sounds normal.', diagnosis: 'Chronic stable angina (I20.8)', advice: 'Avoid exertion till review. Come to emergency if pain at rest.', vitals: { systolic: 150, diastolic: 92, pulse: 88, temperatureC: 36.6, spo2: 97, weightKg: 75 }, medicines: [['Aspirin 75 mg', '1 tablet', '0-1-0', '30 days', 'After lunch'], ['Atorvastatin 10 mg', '1 tablet', '0-0-1', '30 days', null]], orders: ['ECHO', 'LIPID'], followUp: 7 },
    { patient: 25, doctor: 'joshi', complaints: 'Routine BP review; occasional headache', examination: 'No signs of heart failure.', diagnosis: 'Essential hypertension, controlled (I10)', advice: 'Salt under 5 g a day. Continue medicines.', vitals: { systolic: 134, diastolic: 84, pulse: 72, temperatureC: 36.6, spo2: 98, weightKg: 64 }, medicines: [['Amlodipine 5 mg', '1 tablet', '1-0-0', '30 days', null]], orders: [], followUp: 90 },
    { patient: 22, doctor: 'mehta', complaints: 'Sore throat and fever for 2 days', examination: 'Tonsils enlarged with exudate.', diagnosis: 'Acute tonsillitis (J03.9)', advice: 'Warm saline gargles. Complete the antibiotic course.', vitals: { systolic: 120, diastolic: 78, pulse: 96, temperatureC: 38.6, spo2: 98, weightKg: 80 }, medicines: [['Azithromycin 500 mg', '1 tablet', '1-0-0', '3 days', 'One hour before food'], ['Paracetamol 500 mg', '1 tablet', '1-1-1', '3 days', 'Only if fever']], orders: [] },
    { patient: 26, doctor: 'shah', complaints: 'Low back pain after lifting a load', examination: 'Paraspinal spasm, SLR negative.', diagnosis: 'Acute lumbar strain (S39.012)', advice: 'Hot fomentation, back exercises after pain settles.', vitals: { systolic: 128, diastolic: 82, pulse: 74, temperatureC: 36.7, spo2: 99, weightKg: 82 }, medicines: [['Paracetamol 500 mg', '1 tablet', '1-0-1', '5 days', 'After food']], orders: [] },
  ];
  const visits: { visit: Visit; id: string; appointmentId: string; version: number }[] = [];
  for (const v of VISITS) {
    const p = P(v.patient);
    const doctor = S(v.doctor);
    const appt = await frontDesk('POST', '/appointments', { patientId: p.id, doctorId: doctor.staffId, date: today, time: null, kind: 'WALK_IN', visitType: v.followUp && v.patient === 1 ? 'FOLLOW_UP' : 'NEW', reason: v.complaints.split(',')[0] });
    await nurse('POST', `/patients/${p.id}/vitals`, v.vitals);
    let visit = await doctor.call('POST', '/opd/visits', { appointmentId: appt.id });
    visit = await doctor.call('PATCH', `/opd/visits/${visit.id}`, {
      complaints: v.complaints, examination: v.examination, diagnosis: v.diagnosis, advice: v.advice,
      followUpDate: v.followUp ? dayIn(tz, v.followUp) : null,
      admissionAdvised: Boolean(v.admit), admissionReason: v.admit ?? null,
      medicines: v.medicines.map(([medicine, dose, frequency, duration, instructions]) => ({ medicine, dose, frequency, duration, instructions: instructions ?? null })),
      orders: v.orders.map((code) => ({ serviceId: service[code], note: null })),
      version: visit.version,
    });
    visit = await doctor.call('POST', `/opd/visits/${visit.id}/complete`, { version: visit.version });
    visits.push({ visit: v, id: visit.id, appointmentId: appt.id, version: visit.version });
  }
  // Still waiting in today's queue, and one consultation under way.
  for (const [i, doctor, reason] of [[27, 'mehta', 'Headache and giddiness'], [29, 'patel', 'White discharge'], [35, 'shah', 'Shoulder pain'], [18, 'joshi', 'Palpitations']] as const) {
    await frontDesk('POST', '/appointments', { patientId: P(i).id, doctorId: S(doctor).staffId, date: today, time: null, kind: 'WALK_IN', visitType: 'NEW', reason });
  }
  const ongoing = await frontDesk('POST', '/appointments', { patientId: P(30).id, doctorId: S('mehta').staffId, date: today, time: null, kind: 'WALK_IN', visitType: 'NEW', reason: 'Cough for 2 weeks' });
  await nurse('POST', `/patients/${P(30).id}/vitals`, { systolic: 118, diastolic: 76, pulse: 88, temperatureC: 37.6, spo2: 96, weightKg: 61 });
  const ongoingVisit = await S('mehta').call('POST', '/opd/visits', { appointmentId: ongoing.id });
  await S('mehta').call('PATCH', `/opd/visits/${ongoingVisit.id}`, { complaints: 'Cough with sputum for 2 weeks, evening fever', examination: 'Crepitations right upper zone', version: ongoingVisit.version });
  log(`OPD: ${VISITS.length} completed consultations, 4 waiting, 1 in consultation`);

  // ---- Appointments for the coming days (front desk) ----
  let booked = 0;
  const later: Data[] = [];
  const startHour = hourIn(tz);
  const bookings: [number, string, number, string, string][] = [
    [2, 'mehta', 1, '10:00', 'Follow-up of fever'], [5, 'mehta', 1, '10:15', 'Diabetes review'], [7, 'desai', 1, '10:00', 'Vaccination due'],
    [10, 'shah', 1, '11:00', 'Knee pain'], [13, 'patel', 1, '10:30', 'Antenatal check-up'], [16, 'desai', 1, '17:30', 'Recurrent cough'],
    [19, 'joshi', 1, '11:30', 'Breathlessness'], [21, 'patel', 2, '09:30', 'Irregular periods'], [23, 'mehta', 2, '09:45', 'Joint pains'],
    [24, 'shah', 2, '10:00', 'Wrist injury follow-up'], [28, 'joshi', 2, '17:00', 'ECG review'], [31, 'desai', 2, '10:15', 'Growth check-up'],
    [33, 'mehta', 3, '10:00', 'Breathlessness on exertion'], [34, 'desai', 3, '11:00', 'Fever'], [36, 'patel', 3, '12:00', 'Pregnancy confirmation'],
    [37, 'shah', 3, '17:15', 'Neck pain'], [38, 'joshi', 3, '18:00', 'Chest pain review'], [39, 'mehta', 4, '09:30', 'Annual health check'],
  ];
  if (startHour < 18) bookings.push([2, 'desai', 0, '19:00', 'Child with cold'], [10, 'joshi', 0, '19:30', 'BP check']);
  for (const [i, doctor, offset, time, reason] of bookings) {
    let date = dayIn(tz, offset);
    if (offset > 0 && new Date(`${date}T00:00:00Z`).getUTCDay() === 0) date = dayIn(tz, offset + 1); // closed on Sundays
    later.push(await frontDesk('POST', '/appointments', { patientId: P(i).id, doctorId: S(doctor).staffId, date, time, kind: 'SCHEDULED', visitType: 'NEW', reason }));
    booked += 1;
  }
  const moved = later[3];
  await frontDesk('POST', `/appointments/${moved.id}/reschedule`, { date: moved.date, time: '12:00', version: moved.version });
  const cancelled = later[8];
  await frontDesk('POST', `/appointments/${cancelled.id}/status`, { status: 'CANCELLED', reason: 'Patient called: travelling out of town', version: cancelled.version });
  log(`${booked} appointments booked ahead, 1 rescheduled, 1 cancelled`);

  // ---- OPD bills: one per finished visit, paid in cash, UPI or card (cashier) ----
  const modes = ['CASH', 'UPI', 'CARD', 'UPI', 'CASH'] as const;
  let billed = 0;
  const unpaidVisit = visits[visits.length - 1]!;
  for (const [n, v] of visits.entries()) {
    const draft = await cashier('POST', `/opd/visits/${v.id}/bill`, { version: v.version });
    let bill = await cashier('GET', `/billing/bills/${draft.billId}`);
    bill = await cashier('POST', `/billing/bills/${bill.id}/finalise`, { version: bill.version });
    billed += 1;
    if (v === unpaidVisit) continue; // left unpaid: shows on pending dues
    const mode = modes[n % modes.length]!;
    await cashier('POST', '/billing/payments', {
      patientId: P(v.visit.patient).id, billId: bill.id, kind: 'PAYMENT', mode, amountMinor: bill.totalMinor,
      reference: mode === 'UPI' ? `UPI${String(412_000_000 + n * 7_341).slice(0, 9)}` : mode === 'CARD' ? `POS-${4410 + n}` : null,
    });
  }
  log(`${billed} OPD bills finalised, ${billed - 1} paid (cash, UPI, card), 1 left due`);

  // A senior citizen concession: the cashier cannot approve it, the administrator does.
  const senior = P(32);
  let discounted = await cashier('POST', '/billing/bills', {
    patientId: senior.id, note: 'ECG and chest X-ray on walk-in request',
    discountReason: 'Senior citizen concession, 10%',
    items: [{ serviceId: service['ECG'], quantity: 1, discountMinor: rupees(30) }, { serviceId: service['XR-CHEST'], quantity: 1, discountMinor: rupees(45) }],
  });
  await refused('DISCOUNT_APPROVAL_REQUIRED', () => cashier('POST', `/billing/bills/${discounted.id}/finalise`, { version: discounted.version }));
  discounted = await manager('POST', `/billing/bills/${discounted.id}/finalise`, { version: discounted.version });
  await cashier('POST', '/billing/payments', { patientId: senior.id, billId: discounted.id, kind: 'PAYMENT', mode: 'CASH', amountMinor: discounted.totalMinor });
  log('discounted bill approved by the administrator and paid');

  // An ultrasound paid for but not done: refunded.
  const refundPatient = P(21);
  let usg = await cashier('POST', '/billing/bills', { patientId: refundPatient.id, items: [{ serviceId: service['USG-ABD'], quantity: 1 }, { serviceId: service['MED-CERT'], quantity: 1 }] });
  usg = await cashier('POST', `/billing/bills/${usg.id}/finalise`, { version: usg.version });
  await cashier('POST', '/billing/payments', { patientId: refundPatient.id, billId: usg.id, kind: 'PAYMENT', mode: 'UPI', amountMinor: usg.totalMinor, reference: 'UPI418876213' });
  await cashier('POST', '/billing/payments', { patientId: refundPatient.id, billId: usg.id, kind: 'REFUND', mode: 'CASH', amountMinor: rupees(1200), note: 'Ultrasound not done: sonologist on leave; patient referred outside' });
  log('one payment refunded');

  // ---- Lab: OPD orders arrive by event; collect, enter, verify (lab) ----
  const orders: Data[] = await labTech('GET', '/lab/orders', undefined, 'source=OPD&pageSize=100');
  // value per parameter name, per patient; anything not listed is a normal value.
  const RESULTS: Record<number, Record<string, string>> = {
    0: { Haemoglobin: '14.8', 'Total leucocyte count': '3.1', 'Platelet count': '82', 'NS1 antigen index': '3.84' },
    1: { TSH: '7.82', 'Total cholesterol': '226', Triglycerides: '178', 'HDL cholesterol': '42', 'LDL cholesterol': '148' },
    8: { 'Fasting glucose': '186', HbA1c: '8.4', 'Serum creatinine': '1.02', 'Blood urea': '32', Sodium: '138', Potassium: '4.4' },
    12: { 'Serum creatinine': '2.46', 'Blood urea': '78', Sodium: '133', Potassium: '5.6', Haemoglobin: '9.6', 'Total leucocyte count': '7.2', 'Platelet count': '210' },
    11: { Haemoglobin: '10.9', 'Total leucocyte count': '8.4', 'Platelet count': '256' },
    9: { Haemoglobin: '8.2', 'Total leucocyte count': '6.9', 'Platelet count': '298', TSH: '2.14' },
    4: { 'Total cholesterol': '238', Triglycerides: '196', 'HDL cholesterol': '36', 'LDL cholesterol': '162' },
  };
  const NORMAL: Record<string, string> = { Haemoglobin: '13.6', 'Total leucocyte count': '7.4', 'Platelet count': '245', 'Fasting glucose': '92', HbA1c: '5.4', TSH: '2.1' };
  const patientIndex = (id: string) => patients.findIndex((p) => p.id === id);
  let verified = 0;
  let collectedOnly = 0;
  for (const [n, summary] of orders.entries()) {
    let order = await labTech('GET', `/lab/orders/${summary.id}`);
    const idx = patientIndex(order.patient?.id ?? order.patientId);
    if (idx === 9) continue; // still waiting for the sample
    order = await labTech('POST', `/lab/orders/${order.id}/collect`, { sampleType: LAB_TESTS.find((t) => labTest[t.code].id === order.items[0].testId)?.sample ?? 'BLOOD', version: order.version });
    if (idx === 11) {
      collectedOnly += 1;
      continue; // sample in the lab, results not out yet
    }
    const results = order.items.flatMap((it: Data) => {
      const test = Object.values(labTest).find((t) => t.id === it.testId);
      return (test?.parameters ?? []).map((param: Data) => ({ orderItemId: it.id, parameterId: param.id, value: RESULTS[idx]?.[param.name] ?? NORMAL[param.name] ?? String(param.defaultNormalLow ?? 0), notes: null }));
    });
    order = await labTech('POST', `/lab/orders/${order.id}/results`, { results, version: order.version });
    if (n % 5 === 4) continue; // entered, waiting for the pathologist
    await refused('SAME_PERSON_VERIFY', () => labTech('POST', `/lab/orders/${order.id}/verify`, { version: order.version }));
    await pathologist('POST', `/lab/orders/${order.id}/verify`, { version: order.version });
    verified += 1;
  }
  // A walk-in with a private doctor's slip.
  const walkInLab = await frontDesk('POST', '/lab/orders', { patientId: P(19).id, source: 'WALK_IN', orderingDoctorId: null, testIds: [labTest['CBC'].id, labTest['CRP'].id] });
  log(`lab: ${orders.length} OPD orders (${verified} verified by the pathologist, ${collectedOnly} collected), 1 walk-in order (${walkInLab.orderNumber ?? 'ordered'})`);

  // ---- Pharmacy: dispense prescriptions, counter sales, a return (pharmacist) ----
  const byName = (name: string) => Object.values(medicine).find((m) => m.name === name);
  let dispensed = 0;
  for (const v of visits) {
    if (v.visit.medicines.length === 0 || v.visit.patient === 0) continue;
    const rx = await pharmacist('GET', `/pharmacy/prescriptions/${v.id}`);
    const items = [];
    for (const line of rx.items) {
      const med = line.medicineId ? Object.values(medicine).find((m) => m.id === line.medicineId) : byName(line.medicine);
      if (!med) continue;
      const days = Number.parseInt(line.duration, 10) || 5;
      const perDay = /^\d-\d-\d$/.test(line.frequency) ? line.frequency.split('-').reduce((a: number, b: string) => a + Number(b), 0) : 1;
      const quantity = ['SYRUP', 'INHALER', 'INJECTION', 'INFUSION'].includes(med.form) ? 1 : Math.min(Math.max(perDay * days, 1), 60);
      items.push({ prescriptionItemId: line.id, medicineId: med.id, batchId: await batchOf(med.code), quantity, substitutionReason: null });
    }
    if (items.length === 0) continue;
    const body = { visitId: v.id, patientId: rx.patientId, note: null, allergyOverrideReason: null, items };
    let sale;
    try {
      sale = await pharmacist('POST', '/pharmacy/dispense', body);
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'ALLERGY_WARNING')) throw error;
      sale = await pharmacist('POST', '/pharmacy/dispense', { ...body, allergyOverrideReason: 'Checked with the prescribing doctor: not a cross-reacting drug' });
    }
    dispensed += 1;
    if (sale.billId) {
      let bill = await pharmacist('GET', `/billing/bills/${sale.billId}`);
      if (bill.status === 'DRAFT') bill = await pharmacist('POST', `/billing/bills/${bill.id}/finalise`, { version: bill.version });
      await pharmacist('POST', '/billing/payments', { patientId: rx.patientId, billId: bill.id, kind: 'PAYMENT', mode: dispensed % 2 ? 'CASH' : 'UPI', amountMinor: bill.totalMinor, reference: dispensed % 2 ? null : `UPI4199${dispensed}0321` });
    }
  }
  // Over the counter, without a prescription.
  await pharmacist('POST', '/pharmacy/sales', { patientId: null, note: 'Counter sale', items: [{ medicineId: medicine['CET10'].id, batchId: await batchOf('CET10'), quantity: 10 }] });
  await pharmacist('POST', '/pharmacy/sales', { patientId: null, note: 'Counter sale', items: [{ medicineId: medicine['ORS'].id, batchId: await batchOf('ORS'), quantity: 5 }, { medicineId: medicine['PCM500'].id, batchId: await batchOf('PCM500'), quantity: 15 }] });
  const toReturn = await pharmacist('POST', '/pharmacy/sales', { patientId: P(28).id, note: 'Prescription from outside doctor', items: [{ medicineId: medicine['AMOX500'].id, batchId: await batchOf('AMOX500'), quantity: 15 }, { medicineId: medicine['PAN40'].id, batchId: await batchOf('PAN40'), quantity: 10 }] });
  if (toReturn.billId) {
    let bill = await pharmacist('GET', `/billing/bills/${toReturn.billId}`);
    if (bill.status === 'DRAFT') bill = await pharmacist('POST', `/billing/bills/${bill.id}/finalise`, { version: bill.version });
    await pharmacist('POST', '/billing/payments', { patientId: P(28).id, billId: bill.id, kind: 'PAYMENT', mode: 'CASH', amountMinor: bill.totalMinor });
  }
  const sold = await pharmacist('GET', `/pharmacy/sales/${toReturn.id}`);
  const amoxLine = sold.lines.find((l: Data) => l.medicineId === medicine['AMOX500'].id);
  await pharmacist('POST', '/pharmacy/returns', { saleId: toReturn.id, reason: 'Doctor changed the antibiotic; unopened strip returned', items: [{ saleLineId: amoxLine.id, medicineId: amoxLine.medicineId, batchId: amoxLine.batchId, quantity: 5 }] });
  log(`pharmacy: ${dispensed} prescriptions dispensed and paid, 3 counter sales, 1 return`);

  // ---- IPD: admissions with deposits, rounds, medication chart, transfer, indent, discharge ----
  const dengueVisit = visits.find((v) => v.visit.patient === 0)!;
  const ADMIT = [
    { key: 'dengue', patient: 0, doctor: 'mehta', dept: 'GENMED', bed: 'GM-02', reason: 'Dengue fever with thrombocytopenia (platelets 82,000)', source: 'OPD', sourceVisitId: dengueVisit.id, deposit: 10_000, mode: 'CASH' },
    { key: 'femur', patient: 32, doctor: 'shah', dept: 'ORTHO', bed: '201-A', reason: 'Fracture neck of right femur after a fall at home; for surgery', source: 'DIRECT', deposit: 50_000, mode: 'UPI' },
    { key: 'angina', patient: 18, doctor: 'joshi', dept: 'CARDIO', bed: 'ICU-01', reason: 'Unstable angina; for monitoring and angiography', source: 'DIRECT', deposit: 25_000, mode: 'CARD' },
    { key: 'hyperemesis', patient: 13, doctor: 'patel', dept: 'GYN', bed: 'GF-03', reason: 'Hyperemesis gravidarum, 10 weeks, unable to keep fluids down', source: 'DIRECT', deposit: 5_000, mode: 'CASH' },
    { key: 'gastro', patient: 34, doctor: 'desai', dept: 'PAED', bed: 'PD-01', reason: 'Acute gastroenteritis with dehydration', source: 'DIRECT', deposit: 5_000, mode: 'UPI' },
  ] as const;
  const stay: Record<string, Data> = {};
  for (const a of ADMIT) {
    stay[a.key] = await admissions('POST', '/ipd/admissions', {
      patientId: P(a.patient).id, admittingDoctorId: S(a.doctor).userId, departmentId: dept[a.dept], bedId: beds[a.bed], reason: a.reason, source: a.source,
      sourceVisitId: 'sourceVisitId' in a ? a.sourceVisitId : null, depositMinor: rupees(a.deposit), depositMode: a.mode,
    });
  }
  // Rounds and nursing notes.
  const note = (key: string, who: Call, kind: string, text: string) => who('POST', `/ipd/admissions/${stay[key].id}/notes`, { kind, note: text });
  await note('dengue', S('mehta').call, 'ROUND', 'Day 1. Febrile 101 F, no bleeding. Platelets 82,000. Plan: IV fluids, paracetamol, repeat CBC 12-hourly.');
  await note('dengue', S('parmar').call, 'NURSING', 'Admitted to GM-02. IV line secured in left hand. Intake-output chart started. Patient comfortable.');
  await note('femur', S('shah').call, 'ROUND', 'Shortening and external rotation of right leg. X-ray: displaced neck of femur fracture. Planned for hemiarthroplasty. Fitness from physician awaited.');
  await note('femur', S('thomas').call, 'NURSING', 'Skin traction applied. Pain score 6/10 before analgesic, 3/10 after.');
  await note('angina', S('joshi').call, 'ROUND', 'Chest pain at rest last night. ECG: ST depression V4-V6. On dual antiplatelets. Troponin awaited. Plan coronary angiography tomorrow.');
  await note('hyperemesis', S('patel').call, 'PROGRESS', 'Vomiting reduced after IV fluids and antiemetic. Started sips of oral fluids.');
  await note('gastro', S('desai').call, 'ROUND', 'Some dehydration corrected. Passing urine. Continue ORS, observe 24 hours.');
  // Medication chart: the doctor orders, the nurse gives.
  const order = async (key: string, doctor: string, code: string, dose: string, route: string, frequency: string, instructions: string | null) =>
    S(doctor).call('POST', `/ipd/admissions/${stay[key].id}/medications`, { medicineId: medicine[code].id, medicine: medicine[code].name, dose, route, frequency, instructions, startDate: today, stopDate: null });
  const pcm = await order('dengue', 'mehta', 'PCM500', '500 mg', 'Oral', 'TDS', 'If temperature above 100 F');
  await order('dengue', 'mehta', 'NS500', '500 mL', 'IV', '8 hourly', 'Run over 8 hours');
  await order('femur', 'shah', 'CEFTRI1G', '1 g', 'IV', 'BD', 'After test dose');
  await order('femur', 'shah', 'PCM500', '500 mg', 'Oral', 'TDS', null);
  await order('angina', 'joshi', 'ASP75', '75 mg', 'Oral', 'OD', 'After lunch');
  await order('angina', 'joshi', 'CLOP75', '75 mg', 'Oral', 'OD', null);
  await order('angina', 'joshi', 'ATOR10', '10 mg', 'Oral', 'HS', null);
  await order('hyperemesis', 'patel', 'ONDAN4', '4 mg', 'Oral', 'TDS', 'Half an hour before meals');
  const stopped = await order('gastro', 'desai', 'ONDAN4', '2 mg', 'Oral', 'SOS', 'For vomiting');
  await S('desai').call('POST', `/ipd/admissions/${stay['gastro'].id}/medications/${stopped.id}/stop`, { reason: 'No vomiting for 12 hours' });
  await S('parmar').call('POST', `/ipd/admissions/${stay['dengue'].id}/medications/${pcm.id}/doses`, { dueTime: new Date().toISOString(), status: 'GIVEN', notes: 'Temperature 101.2 F' });
  log(`IPD: ${ADMIT.length} admissions with deposits, notes and medication charts`);

  // Patient's family asked for a private room.
  const femur = await admin('GET', `/ipd/admissions/${stay['femur'].id}`);
  await admin('POST', `/ipd/admissions/${femur.id}/transfer`, { toBedId: beds['302'], notes: 'Family requested a private room' });
  // Ward indent: the nurse asks, the pharmacy dispenses onto the running bill.
  const indent = await S('thomas').call('POST', '/pharmacy/indents', {
    admissionId: stay['dengue'].id, note: 'For the next 24 hours',
    lines: [{ medicineId: medicine['NS500'].id, quantity: 3, note: null }, { medicineId: medicine['PCM500'].id, quantity: 6, note: null }],
  });
  await pharmacist('POST', `/pharmacy/indents/${indent.id}/dispense`, { version: indent.version, note: null, allergyOverrideReason: null, items: indent.lines.map((l: Data) => ({ indentLineId: l.id, quantity: l.quantity })) });
  const femurIndent = await S('thomas').call('POST', '/pharmacy/indents', { admissionId: stay['femur'].id, note: null, lines: [{ medicineId: medicine['CEFTRI1G'].id, quantity: 2, note: null }] });
  log(`1 transfer, 2 ward indents (1 dispensed, ${femurIndent.status === 'REQUESTED' ? '1 waiting' : '1 more'})`);

  // A full discharge: summary, final bill, payment of the balance, clearance.
  await S('mehta').call('POST', `/ipd/admissions/${stay['dengue'].id}/discharge-summary`, {
    finalDiagnosis: 'Dengue fever (NS1 positive) with thrombocytopenia, recovering',
    treatmentGiven: 'IV fluids, paracetamol, platelet monitoring. No transfusion needed. Platelets rose to 1,24,000.',
    conditionAtDischarge: 'Afebrile for 48 hours, eating well, stable',
    followUpAdvice: `Review in OPD with CBC on ${dayIn(tz, 5)}. Come back at once if bleeding, abdominal pain or vomiting.`,
    medicinesAdvice: 'Paracetamol 500 mg if fever. Avoid ibuprofen and aspirin.',
  });
  let dengue = await admin('GET', `/ipd/admissions/${stay['dengue'].id}`);
  let ipdBill = await admin('POST', `/ipd/admissions/${dengue.id}/bill/finalise`, { version: dengue.version });
  if (ipdBill.balanceDueMinor > 0) {
    await cashier('POST', '/billing/payments', { patientId: P(0).id, billId: ipdBill.billId, kind: 'PAYMENT', mode: 'CARD', amountMinor: ipdBill.balanceDueMinor, reference: 'POS-5521' });
  }
  dengue = await admin('GET', `/ipd/admissions/${stay['dengue'].id}`);
  await admin('POST', `/ipd/admissions/${dengue.id}/discharge`, { version: dengue.version });
  ipdBill = await admin('GET', `/ipd/admissions/${dengue.id}/bill`);
  log(`1 discharge with summary and final bill ${ipdBill.billNumber}; ${ADMIT.length - 1} still admitted`);

  // ---- Emergency (casualty nurse and emergency doctor) ----
  const casualty = S('solanki').call;
  const er = S('trivedi').call;
  const rta = await casualty('POST', '/emergency/cases', { patientId: null, newPatient: { gender: 'MALE', ageYears: 35 }, chiefComplaint: 'Road traffic accident: two-wheeler skid, head injury, drowsy', triageLevel: 2, triageNotes: 'GCS 13, bleeding from scalp wound' });
  let rtaCase = await er('PATCH', `/emergency/cases/${rta.id}/triage`, { triageLevel: 1, triageNotes: 'GCS dropped to 10; airway secured', version: rta.version });
  await er('POST', `/emergency/cases/${rta.id}/notes`, { note: 'Scalp laceration sutured. CT brain advised. IV fluids and analgesia started.' });
  rtaCase = await er('GET', `/emergency/cases/${rta.id}`);
  rtaCase = await casualty('POST', `/emergency/cases/${rta.id}/complete-details`, { firstName: 'Suresh', lastName: 'Vaghela', gender: 'MALE', ageYears: 35, phone: '9724501836', version: rtaCase.version });
  rtaCase = await er('GET', `/emergency/cases/${rta.id}`);
  if (rtaCase.status === 'WAITING') rtaCase = await er('PATCH', `/emergency/cases/${rta.id}/status`, { status: 'IN_TREATMENT', disposition: null, dispositionNotes: null, version: rtaCase.version });
  const rtaAdmitted = await er('POST', `/emergency/cases/${rta.id}/admit`, { admittingDoctorId: S('trivedi').userId, bedId: beds['ICU-02'], departmentId: dept['EMERG'], reason: 'Head injury with falling GCS, for ICU observation', version: rtaCase.version });
  // The admit call answers with the case; the admission it opened is what ICU and nursing chart on.
  stay['rta'] = { id: rtaAdmitted.admissionId as string };

  const asthma = await casualty('POST', '/emergency/cases', { patientId: P(17).id, newPatient: null, chiefComplaint: 'Breathlessness and wheeze since evening', triageLevel: 3, triageNotes: 'SpO2 92% on room air' });
  let c = await er('PATCH', `/emergency/cases/${asthma.id}/status`, { status: 'IN_TREATMENT', disposition: null, dispositionNotes: null, version: asthma.version });
  await er('POST', `/emergency/cases/${asthma.id}/notes`, { note: 'Three salbutamol nebulisations. SpO2 now 97%. Wheeze reduced.' });
  c = await er('GET', `/emergency/cases/${asthma.id}`);
  await er('PATCH', `/emergency/cases/${asthma.id}/status`, { status: 'DISCHARGED', disposition: 'Home with inhaler and advice', dispositionNotes: 'Review in paediatric OPD in 3 days', version: c.version });

  const dogBite = await casualty('POST', '/emergency/cases', { patientId: P(36).id, newPatient: null, chiefComplaint: 'Stray dog bite on left calf', triageLevel: 4, triageNotes: 'Category III wound, bleeding controlled' });
  c = await er('PATCH', `/emergency/cases/${dogBite.id}/status`, { status: 'IN_TREATMENT', disposition: null, dispositionNotes: null, version: dogBite.version });
  await er('POST', `/emergency/cases/${dogBite.id}/notes`, { note: 'Wound washed for 15 minutes with soap and water. First dose of anti-rabies vaccine and rabies immunoglobulin given.' });
  c = await er('GET', `/emergency/cases/${dogBite.id}`);
  await er('PATCH', `/emergency/cases/${dogBite.id}/status`, { status: 'DISCHARGED', disposition: 'Home; vaccine schedule days 3, 7 and 28', dispositionNotes: null, version: c.version });

  const chestPain = await casualty('POST', '/emergency/cases', { patientId: P(4).id, newPatient: null, chiefComplaint: 'Severe chest pain with sweating for 1 hour', triageLevel: 1, triageNotes: 'BP 90/60, pulse 112' });
  c = await er('PATCH', `/emergency/cases/${chestPain.id}/status`, { status: 'IN_TREATMENT', disposition: null, dispositionNotes: null, version: chestPain.version });
  await er('POST', `/emergency/cases/${chestPain.id}/notes`, { note: 'ECG: ST elevation in II, III, aVF. Loading dose of aspirin and clopidogrel given. Cath lab not available tonight.' });
  c = await er('GET', `/emergency/cases/${chestPain.id}`);
  await er('PATCH', `/emergency/cases/${chestPain.id}/status`, { status: 'TRANSFERRED', disposition: 'Transferred to a higher centre for primary angioplasty', dispositionNotes: 'Sent by cardiac ambulance with a nurse; ECG copy sent', version: c.version });

  const snake = await casualty('POST', '/emergency/cases', { patientId: null, newPatient: { firstName: 'Lalji', lastName: 'Bharwad', gender: 'MALE', ageYears: 52, phone: '9913204578' }, chiefComplaint: 'Snake bite on right foot while working in the field', triageLevel: 2, triageNotes: 'Fang marks, local swelling, no bleeding' });
  await er('PATCH', `/emergency/cases/${snake.id}/status`, { status: 'IN_TREATMENT', disposition: null, dispositionNotes: null, version: snake.version });
  await er('POST', `/emergency/cases/${snake.id}/notes`, { note: '20-minute whole blood clotting test sent. Limb immobilised. Watching for signs of envenomation.' });
  await casualty('POST', '/emergency/cases', { patientId: P(38).id, newPatient: null, chiefComplaint: 'Fever and body ache since morning', triageLevel: 5, triageNotes: null });
  log('emergency: 6 cases (1 admitted to ICU, 2 discharged, 1 transferred, 1 in treatment, 1 waiting)');

  // ---- Store indent from the ward, issued by the store ----
  const storeIndent = await S('thomas').call('POST', '/inventory/indents', {
    departmentId: dept['GENMED'], note: 'Weekly ward requirement',
    lines: [{ itemId: item['GLV-EXM'], quantity: 6 }, { itemId: item['SYR-5'], quantity: 200 }, { itemId: item['IV-SET'], quantity: 40 }, { itemId: item['BEDSHEET'], quantity: 20 }],
  });
  await storeKeeper('POST', `/inventory/indents/${storeIndent.id}/issue`, {
    version: storeIndent.version,
    lines: storeIndent.lines.map((l: Data) => ({ lineId: l.id, quantity: l.itemId === item['BEDSHEET'] ? 12 : l.quantityRequested })),
  });
  await S('solanki').call('POST', '/inventory/indents', { departmentId: dept['EMERG'], note: 'Casualty top-up', lines: [{ itemId: item['GAUZE'], quantity: 30 }, { itemId: item['CANN-20'], quantity: 25 }] });
  log('store: 2 indents (1 issued, partly for bed sheets; 1 waiting)');

  // ---- Every other module, each linked to the records above (src/database/demo/*.ts) ----
  const roleList: Data[] = await admin('GET', '/roles');
  const addStaff = async (s: NewStaff) => {
    if (staff[s.key]) return staff[s.key]!;
    const profile = await admin('POST', '/staff', {
      fullName: s.fullName, staffType: s.staffType, designation: s.designation, departmentId: s.dept ? dept[s.dept] : null,
      specialty: s.specialty ?? null, qualifications: s.qualifications ?? null, registrationNumber: s.reg ?? null, phone: s.phone, email: s.email, joinedOn: '2024-04-01',
    });
    const temporaryPassword = `${USER_PASSWORD}Tmp1`;
    const roleIds = s.roles.map((key) => {
      const r = roleList.find((x) => x.key === key);
      if (!r) throw new Error(`Role ${key} is not seeded: run npm run db:seed`);
      return r.id as string;
    });
    await admin('POST', `/staff/${profile.id}/account`, { email: s.email, roleIds, temporaryPassword });
    const call = await login(s.email, temporaryPassword, USER_PASSWORD!);
    const userId = (await call('GET', '/auth/me')).user.id as string;
    staff[s.key] = { staffId: profile.id, userId, call, name: s.fullName };
    logins.push(`${s.email}  ${s.roles.map((r) => roleList.find((x) => x.key === r)!.name).join(' + ')}  (${s.fullName}, ${s.designation})`);
    return staff[s.key]!;
  };
  const ctx: DemoContext = {
    admin, browser, tz, today, dayIn: (n) => dayIn(tz, n), log, refused, rupees, ApiError: ApiError as never,
    S, addStaff, P, dept, service, tax, labTest, medicine, batchOf,
    pharmaSupplierId: pharmaSupplier.id, storeSupplierId: storeSupplier.id, item, beds, stay,
    visits: visits.map((v) => ({ patient: v.visit.patient, doctor: v.visit.doctor, id: v.id })),
    emergencyCases: { rta, asthma, dogBite, chestPain, snake },
    logins,
  };
  for (const [name, step] of DEMO_STEPS) {
    console.log(`\n${name}`);
    await step(ctx);
  }

  console.log('\nDemo logins (password: DEMO_USER_PASSWORD; the admin keeps ADMIN_PASSWORD):');
  for (const l of logins) console.log(`  ${l}`);
  if (LOGINS_FILE) {
    writeFileSync(LOGINS_FILE, `Sanjeevani Multispeciality Hospital: demo logins\nStaff password: the DEMO_USER_PASSWORD used when the demo data was made. Admin: ADMIN_PASSWORD.\n\n${logins.join('\n')}\n`);
    console.log(`Written to ${LOGINS_FILE}`);
  }
  console.log('Done.');
}

await main();
