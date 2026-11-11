import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { reportsExcel } from './reports.excel.ts';

async function read(buffer: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  return wb;
}

describe('report workbooks', () => {
  it('writes revenue as rupees, one sheet per grouping, with a total', async () => {
    const buffer = await reportsExcel.revenue({
      from: '2026-11-01',
      to: '2026-11-09',
      billCount: 1,
      totalMinor: 12345,
      byDepartment: [{ id: null, name: 'No department', billCount: 1, totalMinor: 12345 }],
      byDoctor: [],
      byService: [{ serviceId: null, code: 'CONSULT', name: 'Consultation', category: 'CONSULTATION', quantity: 1, totalMinor: 12345 }],
    });
    const wb = await read(buffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['By department', 'By doctor', 'By service']);
    const sheet = wb.getWorksheet('By department')!;
    expect(sheet.getRow(3).values).toEqual([undefined, 'Department', 'Bills', 'Revenue']);
    expect(sheet.getRow(4).getCell(3).value).toBe(123.45);
    expect(sheet.getRow(5).values).toEqual([undefined, 'Total', 1, 123.45]);
  });

  it('writes pending dues with the patient and the total due', async () => {
    const buffer = await reportsExcel.pendingDues({
      data: [{ billId: 'b', billNumber: 'B-1', patient: { id: 'p', mrn: 'MRN-1', fullName: 'Asha Rao' }, finalisedAt: new Date('2026-11-01T00:00:00Z'), totalMinor: 10000, paidMinor: 4000, dueMinor: 6000, daysOutstanding: 10 }],
      meta: { page: 1, pageSize: 5000, total: 1 },
      summary: { billCount: 1, dueMinor: 6000 },
    });
    const sheet = (await read(buffer)).getWorksheet('Pending dues')!;
    expect(sheet.getRow(4).getCell(3).value).toBe('Asha Rao');
    expect(sheet.getRow(4).getCell(8).value).toBe(60);
    expect(sheet.getRow(5).getCell(8).value).toBe(60);
  });
});
