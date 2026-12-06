import { z } from "zod";
import { STAFF_TYPES, type StaffProfile } from "../types";

// Same rule as the API (backend/src/common/phone.ts).
const isPhone = (v: string) => {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d);
};

export const staffSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the full name").max(120),
  staffType: z.enum(STAFF_TYPES, "Choose the type of staff"),
  staffCode: z.string().trim().max(20).regex(/^[A-Za-z0-9_-]*$/, "Use letters, numbers, - or _ only"),
  designation: z.string().trim().max(80),
  departmentId: z.string(),
  specialty: z.string().trim().max(80),
  qualifications: z.string().trim().max(200),
  registrationNumber: z.string().trim().max(40),
  hprId: z.string().trim().refine((v) => !v || /^\d{14}$/.test(v.replace(/[\s-]/g, "")), "An HPR ID is 14 digits, like 71-1234-5678-9012"),
  phone: z.string().refine((v) => !v.trim() || isPhone(v), "Enter a 10-digit mobile number, or a landline with its STD code"),
  email: z.string().trim().max(160, "Keep the email under 160 characters").refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  userId: z.string(),
  joinedOn: z.string(),
});

export type StaffForm = z.infer<typeof staffSchema>;

export interface StaffValues {
  fullName: string;
  staffType: (typeof STAFF_TYPES)[number];
  staffCode: string | null;
  designation: string | null;
  departmentId: string | null;
  specialty: string | null;
  qualifications: string | null;
  registrationNumber: string | null;
  hprId: string | null;
  phone: string | null;
  email: string | null;
  userId: string | null;
  joinedOn: string | null;
}

export const emptyStaff: StaffForm = {
  fullName: "",
  staffType: "" as StaffForm["staffType"],
  staffCode: "",
  designation: "",
  departmentId: "",
  specialty: "",
  qualifications: "",
  registrationNumber: "",
  hprId: "",
  phone: "",
  email: "",
  userId: "",
  joinedOn: "",
};

export function staffToForm(s: StaffProfile): StaffForm {
  return {
    fullName: s.fullName,
    staffType: s.staffType,
    staffCode: s.staffCode ?? "",
    designation: s.designation ?? "",
    departmentId: s.departmentId ?? "",
    specialty: s.specialty ?? "",
    qualifications: s.qualifications ?? "",
    registrationNumber: s.registrationNumber ?? "",
    hprId: s.hprId ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    userId: s.userId ?? "",
    joinedOn: s.joinedOn ?? "",
  };
}

export function formToStaffBody(v: StaffForm): StaffValues {
  const orNull = (s: string) => s.trim() || null;
  return {
    fullName: v.fullName,
    staffType: v.staffType,
    staffCode: orNull(v.staffCode),
    designation: orNull(v.designation),
    departmentId: orNull(v.departmentId),
    specialty: orNull(v.specialty),
    qualifications: orNull(v.qualifications),
    registrationNumber: orNull(v.registrationNumber),
    hprId: orNull(v.hprId.replace(/[\s-]/g, "")),
    phone: orNull(v.phone),
    email: orNull(v.email),
    userId: orNull(v.userId),
    joinedOn: orNull(v.joinedOn),
  };
}

// ---- Schedule ----------------------------------------------------------------

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 09:30");
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export const scheduleSchema = z
  .object({
    sessions: z.array(
      z
        .object({
          dayOfWeek: z.string(),
          startTime: time,
          endTime: time,
          slotMinutes: z.string().regex(/^\d{1,3}$/, "Minutes").refine((v) => Number(v) >= 5 && Number(v) <= 120, "5 to 120"),
          room: z.string().trim().max(40),
        })
        .refine((s) => !time.safeParse(s.startTime).success || !time.safeParse(s.endTime).success || minutes(s.endTime) > minutes(s.startTime), {
          path: ["endTime"],
          message: "Must be after the start",
        }),
    ),
  })
  .superRefine((v, ctx) => {
    v.sessions.forEach((a, i) =>
      v.sessions.forEach((b, j) => {
        if (j > i && a.dayOfWeek === b.dayOfWeek && minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime)) {
          ctx.addIssue({ code: "custom", path: ["sessions", j, "startTime"], message: "Overlaps another session that day" });
        }
      }),
    );
  });

export type ScheduleForm = z.infer<typeof scheduleSchema>;
