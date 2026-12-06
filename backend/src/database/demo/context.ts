// Shared state handed from demo-data.ts to each module's demo step, so every record links to the
// same hospital: the same patients, staff, admissions, medicines and stock. Each step drives the
// RUNNING API as the right staff member, so business rules, audit rows and numbering apply.

export type Data = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Call = (method: string, path: string, body?: unknown, query?: string) => Promise<Data>;

export interface StaffLogin {
  staffId: string;
  userId: string;
  call: Call;
  name: string;
}

export interface NewStaff {
  key: string;
  fullName: string;
  staffType: 'DOCTOR' | 'NURSE' | 'TECHNICIAN' | 'PHARMACIST' | 'ADMINISTRATIVE' | 'OTHER';
  designation: string;
  dept: string | null; // department code, e.g. 'GENMED'
  roles: string[]; // role keys, e.g. ['blood_bank']
  qualifications?: string;
  reg?: string;
  specialty?: string;
  phone: string;
  email: string;
}

export interface DemoContext {
  admin: Call;
  // A fresh browser with its own cookies and no login, e.g. a patient on the portal.
  browser: (label: string) => Call;
  tz: string;
  today: string; // YYYY-MM-DD in the hospital time zone
  dayIn: (offsetDays: number) => string;
  log: (message: string) => void;
  // Runs a call the API must refuse with `code` (shows a rule working); throws otherwise.
  refused: (code: string, run: () => Promise<unknown>) => Promise<void>;
  rupees: (r: number) => number; // to paise
  ApiError: new (...args: never[]) => Error & { status: number; code: string | undefined };

  // Staff by key (see STAFF in demo-data.ts): mehta (gen med), desai (paed), shah (ortho), patel (gyn),
  // joshi (cardio), trivedi (emergency), bhatt (pathologist, lab), thomas, parmar (ward nurses),
  // solanki (casualty nurse), chauhan (front desk), rathod (admissions), vyas (cashier),
  // prajapati (lab tech), modi (pharmacist), thakor (store keeper), kapadia (manager + billing).
  S: (key: string) => StaffLogin;
  // Adds a staff member with a login (idempotent by key within one run).
  addStaff: (s: NewStaff) => Promise<StaffLogin>;
  // Patients by index 0..39 (see PATIENTS in demo-data.ts).
  P: (i: number) => { id: string; name: string; gender: string; phone: string };
  dept: Record<string, string>; // department code -> id: GENMED, PAED, ORTHO, GYN, CARDIO, EMERG, PATH, PHARM
  service: Record<string, string>; // service code -> id (incl. lab test codes and ECG, XR-CHEST, USG-ABD...)
  tax: Record<string, string>;
  labTest: Record<string, Data>; // lab test code -> test (with parameters)
  medicine: Record<string, Data>; // medicine code -> medicine
  batchOf: (code: string) => Promise<string>; // first in-stock batch of a medicine
  pharmaSupplierId: string;
  storeSupplierId: string;
  item: Record<string, string>; // store item code -> id
  beds: Record<string, string>; // bed code -> id (GM-01.., GF-01.., PD-01.., 201-A.., 301.., ICU-01..)
  // Open admissions by key: femur (P32, private 302, ortho), angina (P18, ICU-01, cardio),
  // hyperemesis (P13, GF-03, gyn), gastro (P34, PD-01, paed); dengue (P0) is discharged.
  // rta: the emergency head-injury patient admitted to ICU-02.
  stay: Record<string, Data>;
  // Completed OPD visits: { patient index, doctor key, id }.
  visits: { patient: number; doctor: string; id: string }[];
  emergencyCases: Record<string, Data>; // rta, asthma, dogBite, chestPain, snake
  logins: string[]; // add `${email}  Role  (Name)` lines for new staff
}

export type DemoStep = (ctx: DemoContext) => Promise<void>;
