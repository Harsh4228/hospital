import type { AuthedContext } from '../../common/request-context.ts';
import { businessRule } from '../../common/errors.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import type { LineItem } from './hr.schemas.ts';

export const DAY = 86_400_000;
export const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
export const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
export const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => isoDay(new Date(dayDate(day).getTime() + days * DAY));
export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const monthRange = (year: number, month: number) => {
  const from = `${year}-${String(month).padStart(2, '0')}-01`;
  return { from, to: addDays(from, daysInMonth(year, month) - 1) };
};
export const parseMonth = (value: string) => {
  const [y, m] = value.split('-').map(Number) as [number, number];
  return { year: y, month: m };
};

export async function timezone(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
}

export const lines = (value: unknown) => (Array.isArray(value) ? (value as LineItem[]) : []);

// The staff profile linked to the logged-in user.
export async function ownStaffId(ctx: AuthedContext) {
  const page = await staffService.list(ctx, { page: 1, pageSize: 1, userId: ctx.user.id } as Parameters<typeof staffService.list>[1]);
  const me = page.data[0];
  if (!me) throw businessRule('NO_STAFF_PROFILE', 'Your login is not linked to a staff profile. Ask HR to link it.');
  return me.id;
}

export async function staffNameOrThrow(ctx: AuthedContext, staffId: string) {
  const name = (await staffService.names(ctx, [staffId])).get(staffId);
  if (!name) throw businessRule('INVALID_STAFF', 'Choose a staff member from this hospital.');
  return name;
}

export async function assertDepartment(ctx: AuthedContext, departmentId: string) {
  if (!(await settingsService.getDepartment(ctx, departmentId))) throw businessRule('INVALID_DEPARTMENT', 'Choose a department from this branch.');
}

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}
