// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the HR schemas from backend/wave6-snippets/hr.md in openapi.yaml and `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { HrAttendance, HrCredential, HrLeaveApplication, HrLeaveBalance, HrLeaveType, HrMonthAttendance, HrPayrollRun, HrPayslip, HrRoster, HrSalaryStructure, HrShift } from "./types";

export const contract: [
  SameFields<HrShift, ApiSchema<"HrShift">>,
  SameFields<HrRoster, ApiSchema<"HrRoster">>,
  SameFields<HrAttendance, ApiSchema<"HrAttendance">>,
  SameFields<HrMonthAttendance, ApiSchema<"HrMonthAttendance">>,
  SameFields<HrLeaveType, ApiSchema<"HrLeaveType">>,
  SameFields<HrLeaveApplication, ApiSchema<"HrLeaveApplication">>,
  SameFields<HrLeaveBalance, ApiSchema<"HrLeaveBalance">>,
  SameFields<HrCredential, ApiSchema<"HrCredential">>,
  SameFields<HrSalaryStructure, ApiSchema<"HrSalaryStructure">>,
  SameFields<HrPayrollRun, ApiSchema<"HrPayrollRun">>,
  SameFields<HrPayslip, ApiSchema<"HrPayslip">>,
] = [true, true, true, true, true, true, true, true, true, true, true];
