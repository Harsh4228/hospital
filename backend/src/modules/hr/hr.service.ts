import { attendanceService } from './attendance.service.ts';
import { credentialsService } from './credentials.service.ts';
import { leaveService } from './leave.service.ts';
import { payrollService } from './payroll.service.ts';
import { rosterService } from './roster.service.ts';

export { dayDate, isoDay, type UploadedFile } from './hr.shared.ts';
export { findOverlaps, shiftSpan, type RosterDuty } from './roster.service.ts';
export { HALF_DAY_MINUTES, MAX_SHIFT_MINUTES, dayStatus } from './attendance.service.ts';
export { leaveDays } from './leave.service.ts';
export { computePayslip, type PayslipFigures } from './payroll.service.ts';

// The public hr service: sub-area services (roster and shifts, attendance, leave, credentials, payroll) in one object.
export const hrService = {
  ...rosterService,
  ...attendanceService,
  ...leaveService,
  ...credentialsService,
  ...payrollService,
};
