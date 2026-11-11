// Excel workbooks for the report exports (exceljs). Money is written as rupees with two decimals
// so the sheet can be summed; the source amounts are integer paise.
import ExcelJS from 'exceljs';
import type { reportsService } from './reports.service.ts';

type Report<K extends keyof typeof reportsService> = Awaited<ReturnType<(typeof reportsService)[K]>>;

type ColumnKind = 'text' | 'int' | 'money' | 'percent' | 'date';
interface Column {
  header: string;
  kind?: ColumnKind;
  width?: number;
}

const FORMATS: Record<ColumnKind, string | undefined> = {
  text: undefined,
  int: '#,##0',
  money: '#,##0.00',
  percent: '0.0',
  date: 'dd mmm yyyy',
};

const rupees = (minor: number) => minor / 100;

function addSheet(workbook: ExcelJS.Workbook, name: string, title: string, columns: Column[], rows: (string | number | Date | null)[][]) {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow([title]).font = { bold: true, size: 13 };
  sheet.addRow([]);
  const header = sheet.addRow(columns.map((c) => c.header));
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.border = { bottom: { style: 'thin' } };
  });
  for (const row of rows) sheet.addRow(row);
  columns.forEach((c, i) => {
    const column = sheet.getColumn(i + 1);
    column.width = c.width ?? (c.kind && c.kind !== 'text' ? 16 : 28);
    const format = FORMATS[c.kind ?? 'text'];
    if (format) column.numFmt = format;
  });
  sheet.views = [{ state: 'frozen', ySplit: 3 }];
  return sheet;
}

async function toBuffer(workbook: ExcelJS.Workbook) {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function newWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hospital';
  workbook.created = new Date();
  return workbook;
}

export const reportsExcel = {
  async dailySummary(report: Report<'dailySummary'>) {
    const wb = newWorkbook();
    addSheet(wb, 'Summary', `Daily summary, ${report.date}`, [{ header: 'Measure' }, { header: 'Value', kind: 'int' }], [
      ['OPD visits', report.opdVisits],
      ['OPD visits finished', report.opdCompleted],
      ['Admissions', report.admissions],
      ['Discharges', report.discharges],
    ]);
    const c = report.collections;
    addSheet(
      wb,
      'Collections',
      `Collections, ${report.date} (INR)`,
      [{ header: 'Mode' }, { header: 'Receipts', kind: 'int' }, { header: 'Received', kind: 'money' }, { header: 'Refunded', kind: 'money' }, { header: 'Net', kind: 'money' }],
      [
        ...c.byMode.map((m) => [m.mode, m.count, rupees(m.receivedMinor), rupees(m.refundedMinor), rupees(m.netMinor)]),
        ['Total money (excluding from deposit)', null, rupees(c.receivedMinor), rupees(c.refundedMinor), rupees(c.netMinor)],
      ],
    );
    return toBuffer(wb);
  },

  async revenue(report: Report<'revenue'>) {
    const wb = newWorkbook();
    const range = `${report.from} to ${report.to} (INR)`;
    const groupColumns = (label: string): Column[] => [{ header: label }, { header: 'Bills', kind: 'int' }, { header: 'Revenue', kind: 'money' }];
    addSheet(wb, 'By department', `Revenue by department, ${range}`, groupColumns('Department'), [
      ...report.byDepartment.map((g) => [g.name, g.billCount, rupees(g.totalMinor)]),
      ['Total', report.billCount, rupees(report.totalMinor)],
    ]);
    addSheet(wb, 'By doctor', `Revenue by doctor, ${range}`, groupColumns('Doctor'), [
      ...report.byDoctor.map((g) => [g.name, g.billCount, rupees(g.totalMinor)]),
      ['Total', report.billCount, rupees(report.totalMinor)],
    ]);
    addSheet(
      wb,
      'By service',
      `Revenue by service, ${range}`,
      [{ header: 'Code', width: 14 }, { header: 'Service', width: 36 }, { header: 'Category', width: 16 }, { header: 'Quantity', kind: 'int' }, { header: 'Revenue', kind: 'money' }],
      [...report.byService.map((s) => [s.code, s.name, s.category, s.quantity, rupees(s.totalMinor)]), [null, 'Total', null, null, rupees(report.totalMinor)]],
    );
    return toBuffer(wb);
  },

  async bedOccupancy(report: Report<'bedOccupancy'>) {
    const wb = newWorkbook();
    const columns: Column[] = [
      { header: 'Ward' },
      { header: 'Beds', kind: 'int' },
      { header: 'Occupied', kind: 'int' },
      { header: 'Free', kind: 'int' },
      { header: 'Reserved', kind: 'int' },
      { header: 'Cleaning', kind: 'int' },
      { header: 'Occupancy %', kind: 'percent' },
    ];
    const row = (name: string, c: Omit<Report<'bedOccupancy'>, 'at' | 'byWard'>) => [name, c.totalBeds, c.occupiedBeds, c.freeBeds, c.reservedBeds, c.cleaningBeds, c.occupancyPercent];
    addSheet(wb, 'Occupancy', `Bed occupancy at ${report.at.toISOString()}`, columns, [...report.byWard.map((w) => row(w.wardName, w)), row('All wards', report)]);
    return toBuffer(wb);
  },

  async pharmacy(report: Report<'pharmacy'>) {
    const wb = newWorkbook();
    const range = `${report.from} to ${report.to} (INR)`;
    addSheet(wb, 'Summary', `Pharmacy, ${range}`, [{ header: 'Measure' }, { header: 'Value', kind: 'money' }], [
      ['Sales (including tax)', rupees(report.salesMinor)],
      ['Of which tax', rupees(report.taxMinor)],
      ['Returns refunded', rupees(report.returnsMinor)],
      ['Net sales', rupees(report.netMinor)],
      ['Stock value at cost (now)', rupees(report.stock.costValueMinor)],
      ['Stock value at MRP (now)', rupees(report.stock.mrpValueMinor)],
      ['Expired stock at cost (now)', rupees(report.stock.expiredCostValueMinor)],
    ]);
    addSheet(
      wb,
      'By medicine',
      `Sales by medicine, ${range}`,
      [{ header: 'Code', width: 14 }, { header: 'Medicine', width: 36 }, { header: 'Quantity', kind: 'int' }, { header: 'Sales', kind: 'money' }],
      report.byMedicine.map((m) => [m.code, m.name, m.quantity, rupees(m.totalMinor)]),
    );
    return toBuffer(wb);
  },

  async pendingDues(report: Report<'pendingDuesForExport'>) {
    const wb = newWorkbook();
    addSheet(
      wb,
      'Pending dues',
      'Pending dues (INR). Confidential: contains patient names.',
      [
        { header: 'Bill', width: 18 },
        { header: 'MRN', width: 16 },
        { header: 'Patient', width: 30 },
        { header: 'Finalised', kind: 'date', width: 14 },
        { header: 'Days', kind: 'int', width: 8 },
        { header: 'Total', kind: 'money' },
        { header: 'Paid', kind: 'money' },
        { header: 'Due', kind: 'money' },
      ],
      [
        ...report.data.map((d) => [d.billNumber, d.patient.mrn, d.patient.fullName, d.finalisedAt, d.daysOutstanding, rupees(d.totalMinor), rupees(d.paidMinor), rupees(d.dueMinor)]),
        ['Total', null, `${report.summary.billCount} bills`, null, null, null, null, rupees(report.summary.dueMinor)],
      ],
    );
    return toBuffer(wb);
  },
};
