import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion, staleRecord } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { billingService } from '../billing/index.ts';
import { settingsService } from '../settings/index.ts';
import { accountsRepository as repo, type LedgerWithGroup, type VoucherWithLines } from './accounts.repository.ts';
import {
  MAX_RANGE_DAYS,
  type CreateGroupInput,
  type CreateLedgerInput,
  type CreateVoucherInput,
  type ListVouchersQuery,
  type Nature,
  type RangeQuery,
  type ReverseInput,
  type UpdateLedgerInput,
  type VoucherType,
} from './accounts.schemas.ts';

const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---- The default chart of accounts --------------------------------------------------------------

export const DEFAULT_GROUPS: { code: string; name: string; nature: Nature }[] = [
  { code: 'CUR-ASSETS', name: 'Current assets', nature: 'ASSET' },
  { code: 'CUR-LIAB', name: 'Current liabilities', nature: 'LIABILITY' },
  { code: 'DUTIES', name: 'Duties and taxes', nature: 'LIABILITY' },
  { code: 'INCOME', name: 'Direct income', nature: 'INCOME' },
  { code: 'EXPENSES', name: 'Indirect expenses', nature: 'EXPENSE' },
  { code: 'CAPITAL', name: 'Capital account', nature: 'EQUITY' },
];

export const SYSTEM_LEDGERS = {
  CASH: { group: 'CUR-ASSETS', code: 'CASH', name: 'Cash', cashOrBank: true },
  BANK: { group: 'CUR-ASSETS', code: 'BANK', name: 'Bank', cashOrBank: true },
  PATIENT_RECEIVABLES: { group: 'CUR-ASSETS', code: 'PAT-RECV', name: 'Patient receivables', cashOrBank: false },
  OPD_INCOME: { group: 'INCOME', code: 'OPD-INC', name: 'OPD income', cashOrBank: false },
  IPD_INCOME: { group: 'INCOME', code: 'IPD-INC', name: 'IPD income', cashOrBank: false },
  PHARMACY_INCOME: { group: 'INCOME', code: 'PHARM-INC', name: 'Pharmacy income', cashOrBank: false },
  LAB_INCOME: { group: 'INCOME', code: 'LAB-INC', name: 'Lab and imaging income', cashOrBank: false },
  GST_OUTPUT: { group: 'DUTIES', code: 'GST-OUT', name: 'GST output', cashOrBank: false },
  SUPPLIERS_PAYABLE: { group: 'CUR-LIAB', code: 'SUPP-PAY', name: 'Suppliers payable', cashOrBank: false },
} as const;
export type SystemKey = keyof typeof SYSTEM_LEDGERS;

// Which income ledger a bill line's category goes to.
export function incomeLedgerFor(category: string): SystemKey {
  if (category === 'PHARMACY') return 'PHARMACY_INCOME';
  if (category === 'LAB_TEST' || category === 'IMAGING') return 'LAB_INCOME';
  if (category === 'ROOM' || category === 'NURSING') return 'IPD_INCOME';
  return 'OPD_INCOME';
}

// Which ledger money taken in a payment mode lands in.
export const modeLedger = (mode: string): SystemKey => (mode === 'CASH' ? 'CASH' : 'BANK');

// ---- Rules ----------------------------------------------------------------------------------------

export interface PostingLine {
  ledgerId: string;
  debitMinor: number;
  creditMinor: number;
}

// Each line is a debit or a credit, never both or neither; the debits equal the credits.
// Returns the voucher total.
export function assertBalanced(lines: Pick<PostingLine, 'debitMinor' | 'creditMinor'>[]) {
  lines.forEach((l, i) => {
    if (l.debitMinor > 0 === l.creditMinor > 0) throw businessRule('INVALID_LINE', `Line ${i + 1} needs either a debit or a credit amount, not both.`, { line: i });
  });
  const debit = lines.reduce((s, l) => s + l.debitMinor, 0);
  const credit = lines.reduce((s, l) => s + l.creditMinor, 0);
  if (debit !== credit) throw businessRule('UNBALANCED_VOUCHER', `Debits (${rupees(debit)}) and credits (${rupees(credit)}) must be equal.`, { debitMinor: debit, creditMinor: credit });
  if (debit === 0) throw businessRule('UNBALANCED_VOUCHER', 'The voucher has no amount.');
  return debit;
}

export function assertTypeRule(type: VoucherType, lines: PostingLine[], ledgers: Map<string, { cashOrBank: boolean }>) {
  const cash = (l: PostingLine) => ledgers.get(l.ledgerId)?.cashOrBank === true;
  if (type === 'RECEIPT' && !lines.some((l) => l.debitMinor > 0 && cash(l))) throw businessRule('VOUCHER_TYPE_RULE', 'A receipt debits a cash or bank ledger.');
  if (type === 'PAYMENT' && !lines.some((l) => l.creditMinor > 0 && cash(l))) throw businessRule('VOUCHER_TYPE_RULE', 'A payment credits a cash or bank ledger.');
  if (type === 'CONTRA' && !lines.every(cash)) throw businessRule('VOUCHER_TYPE_RULE', 'A contra voucher moves money between cash and bank ledgers only.');
}

// Nets entries per ledger into one line each, dropping ledgers that net to zero.
export function netLines(entries: PostingLine[]): PostingLine[] {
  const net = new Map<string, number>();
  for (const e of entries) net.set(e.ledgerId, (net.get(e.ledgerId) ?? 0) + e.debitMinor - e.creditMinor);
  return [...net].filter(([, n]) => n !== 0).map(([ledgerId, n]) => ({ ledgerId, debitMinor: n > 0 ? n : 0, creditMinor: n < 0 ? -n : 0 }));
}

// The day-end journal from a day's billing: bills raise receivables against income and GST;
// money taken lands in cash or bank against receivables. ADVANCE moves no money and is skipped.
export function dayEndEntries(
  ledgers: Record<SystemKey, string>,
  billing: { byMode: { mode: string; netMinor: number }[]; revenue: { category: string; totalMinor: number; taxMinor?: number }[] },
): PostingLine[] {
  const entries: PostingLine[] = [];
  const push = (key: SystemKey, signed: number) => {
    if (signed !== 0) entries.push({ ledgerId: ledgers[key], debitMinor: signed > 0 ? signed : 0, creditMinor: signed < 0 ? -signed : 0 });
  };
  for (const r of billing.revenue) {
    const tax = r.taxMinor ?? 0;
    push('PATIENT_RECEIVABLES', r.totalMinor);
    push(incomeLedgerFor(r.category), -(r.totalMinor - tax));
    push('GST_OUTPUT', -tax);
  }
  for (const m of billing.byMode) {
    if (m.mode === 'ADVANCE') continue;
    push(modeLedger(m.mode), m.netMinor);
    push('PATIENT_RECEIVABLES', -m.netMinor);
  }
  return netLines(entries);
}

export function assertRange(range: RangeQuery) {
  const days = (dayDate(range.to).getTime() - dayDate(range.from).getTime()) / DAY;
  if (days < 0) throw businessRule('INVALID_RANGE', 'The end date is before the start date.');
  if (days > MAX_RANGE_DAYS) throw businessRule('INVALID_RANGE', `Choose at most ${MAX_RANGE_DAYS} days.`);
}

// ---- Tally export ---------------------------------------------------------------------------------

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const TALLY_TYPES: Record<VoucherType, string> = { RECEIPT: 'Receipt', PAYMENT: 'Payment', JOURNAL: 'Journal', CONTRA: 'Contra' };
const amount = (minor: number) => (minor / 100).toFixed(2);

// Tally's Import Data XML. A debit is "deemed positive" and carries a negative amount (Tally's sign).
export function tallyXml(vouchers: Pick<VoucherWithLines, 'voucherNumber' | 'type' | 'voucherDate' | 'narration' | 'lines'>[], company: string) {
  const body = vouchers
    .map((v) => {
      const entries = v.lines.map((l) => {
        const debit = l.debitMinor > 0;
        return [
          '        <ALLLEDGERENTRIES.LIST>',
          `          <LEDGERNAME>${xml(l.ledger.name)}</LEDGERNAME>`,
          `          <ISDEEMEDPOSITIVE>${debit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>`,
          `          <AMOUNT>${debit ? `-${amount(l.debitMinor)}` : amount(l.creditMinor)}</AMOUNT>`,
          '        </ALLLEDGERENTRIES.LIST>',
        ].join('\n');
      });
      return [
        '    <TALLYMESSAGE xmlns:UDF="TallyUDF">',
        `      <VOUCHER VCHTYPE="${TALLY_TYPES[v.type]}" ACTION="Create">`,
        `        <DATE>${isoDay(v.voucherDate).replace(/-/g, '')}</DATE>`,
        `        <VOUCHERTYPENAME>${TALLY_TYPES[v.type]}</VOUCHERTYPENAME>`,
        `        <VOUCHERNUMBER>${xml(v.voucherNumber)}</VOUCHERNUMBER>`,
        `        <NARRATION>${xml(v.narration)}</NARRATION>`,
        ...entries,
        '      </VOUCHER>',
        '    </TALLYMESSAGE>',
      ].join('\n');
    })
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<ENVELOPE>',
    '  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>',
    '  <BODY><IMPORTDATA>',
    `  <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${xml(company)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>`,
    '  <REQUESTDATA>',
    body,
    '  </REQUESTDATA>',
    '  </IMPORTDATA></BODY>',
    '</ENVELOPE>',
    '',
  ].join('\n');
}

// ---- Shapes ---------------------------------------------------------------------------------------

async function today(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

function toLedger(l: LedgerWithGroup) {
  return {
    id: l.id,
    groupId: l.groupId,
    groupName: l.group.name,
    nature: l.group.nature,
    code: l.code,
    name: l.name,
    systemKey: l.systemKey,
    cashOrBank: l.cashOrBank,
    openingBalanceMinor: l.openingBalanceMinor,
    isActive: l.isActive,
    version: l.version,
  };
}

async function toVouchers(ctx: AuthedContext, vouchers: VoucherWithLines[], db: Db = prisma) {
  const refIds = [...new Set(vouchers.flatMap((v) => [v.reversalOfId, v.reversedById]).filter((id): id is string => id !== null))];
  const [refs, names] = await Promise.all([repo.voucherNumbers(refIds, db), usersService.names(ctx, vouchers.map((v) => v.createdBy))]);
  const numbers = new Map(refs.map((r) => [r.id, r.voucherNumber]));
  const ref = (id: string | null) => (id ? { id, voucherNumber: numbers.get(id) ?? '' } : null);
  return vouchers.map((v) => ({
    id: v.id,
    voucherNumber: v.voucherNumber,
    type: v.type,
    voucherDate: isoDay(v.voucherDate),
    narration: v.narration,
    totalMinor: v.totalMinor,
    status: v.status,
    source: v.source,
    dayEndDate: v.dayEndDate ? isoDay(v.dayEndDate) : null,
    reversalOf: ref(v.reversalOfId),
    reversedBy: ref(v.reversedById),
    reversedAt: v.reversedAt,
    reverseReason: v.reverseReason,
    createdAt: v.createdAt,
    createdByName: v.createdBy ? (names.get(v.createdBy) ?? null) : null,
    lines: v.lines.map((l) => ({ id: l.id, ledgerId: l.ledgerId, ledgerCode: l.ledger.code, ledgerName: l.ledger.name, debitMinor: l.debitMinor, creditMinor: l.creditMinor, note: l.note })),
    version: v.version,
  }));
}

async function toVoucher(ctx: AuthedContext, v: VoucherWithLines, db: Db = prisma) {
  return (await toVouchers(ctx, [v], db))[0]!;
}

// ---- Internals ------------------------------------------------------------------------------------

// Creates the default groups and ledgers the first time a branch uses accounts.
async function ensureChart(ctx: AuthedContext, db: Db) {
  if ((await repo.countGroups(ctx.user.branchId, db)) > 0) return;
  await repo.lock(`chart:${ctx.user.branchId}`, db);
  if ((await repo.countGroups(ctx.user.branchId, db)) > 0) return;
  const groups = new Map<string, string>();
  for (const g of DEFAULT_GROUPS) {
    const row = await repo.createGroup({ ...scope(ctx), ...stamp(ctx), ...g, isSystem: true }, db);
    groups.set(g.code, row.id);
  }
  for (const [systemKey, l] of Object.entries(SYSTEM_LEDGERS)) {
    await repo.createLedger({ ...scope(ctx), ...stamp(ctx), groupId: groups.get(l.group)!, code: l.code, name: l.name, cashOrBank: l.cashOrBank, systemKey }, db);
  }
  await auditService.record(ctx, { action: 'create', entity: 'account_chart', summary: 'Created the default chart of accounts' }, db);
}

async function systemLedgers(ctx: AuthedContext, db: Db) {
  const rows = await repo.systemLedgers(ctx.user.branchId, db);
  const byKey = Object.fromEntries(rows.map((r) => [r.systemKey!, r.id])) as Record<SystemKey, string>;
  for (const key of Object.keys(SYSTEM_LEDGERS) as SystemKey[]) {
    if (!byKey[key]) throw businessRule('LEDGER_NOT_FOUND', `The ${SYSTEM_LEDGERS[key].name} ledger is missing from the chart of accounts.`);
  }
  return byKey;
}

async function voucherOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const v = await repo.findVoucher(ctx.user.branchId, id, db);
  if (!v) throw notFound('Voucher');
  return v;
}

interface PostInput {
  type: VoucherType;
  voucherDate: string;
  narration: string;
  lines: (PostingLine & { note?: string | null })[];
  source: 'MANUAL' | 'DAY_END' | 'REVERSAL';
  dayEndDate?: string;
  reversalOfId?: string;
}

async function postVoucher(ctx: AuthedContext, input: PostInput, tx: Db) {
  const totalMinor = assertBalanced(input.lines);
  const voucherNumber = await settingsService.nextId(ctx, 'accounts_voucher', tx);
  const voucher = await repo.createVoucher(
    {
      ...scope(ctx),
      ...stamp(ctx),
      voucherNumber,
      type: input.type,
      voucherDate: dayDate(input.voucherDate),
      narration: input.narration,
      totalMinor,
      source: input.source,
      dayEndDate: input.dayEndDate ? dayDate(input.dayEndDate) : null,
      reversalOfId: input.reversalOfId ?? null,
    },
    input.lines.map((l, position) => ({ ...scope(ctx), ...stamp(ctx), ledgerId: l.ledgerId, debitMinor: l.debitMinor, creditMinor: l.creditMinor, note: l.note ?? null, position })),
    tx,
  );
  await auditService.record(
    ctx,
    { action: 'create', entity: 'account_voucher', entityId: voucher.id, summary: `Posted ${input.type.toLowerCase()} voucher ${voucherNumber} for ${rupees(totalMinor)} dated ${input.voucherDate}` },
    tx,
  );
  return voucher;
}

// What a day's billing would post: collections by mode and the bills finalised that day.
async function dayEndDraft(ctx: AuthedContext, date: string, db: Db) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  const [collections, revenue] = await Promise.all([billingService.collections(ctx, date), billingService.revenueLines(ctx, dayRangeIn(timezone, date))]);
  const ledgers = await systemLedgers(ctx, db);
  const lines = dayEndEntries(ledgers, { byMode: collections.byMode, revenue: revenue as { category: string; totalMinor: number; taxMinor?: number }[] });
  return { lines, collectedMinor: collections.netMinor, billedMinor: revenue.reduce((s, r) => s + r.totalMinor, 0) };
}

// ---- Service --------------------------------------------------------------------------------------

export const accountsService = {
  // ---- Chart ----

  async chart(ctx: AuthedContext) {
    await prisma.$transaction((tx) => ensureChart(ctx, tx));
    const groups = await repo.chart(ctx.user.branchId);
    return { groups: groups.map((g) => ({ id: g.id, code: g.code, name: g.name, nature: g.nature, isSystem: g.isSystem, ledgers: g.ledgers.map(toLedger) })) };
  },

  async createGroup(ctx: AuthedContext, input: CreateGroupInput) {
    return prisma.$transaction(async (tx) => {
      await ensureChart(ctx, tx);
      if (await repo.findGroupByCode(ctx.user.branchId, input.code, tx)) throw businessRule('DUPLICATE_CODE', `A group with code ${input.code} already exists.`);
      const g = await repo.createGroup({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'account_group', entityId: g.id, summary: `Added account group ${g.name} (${g.code})` }, tx);
      return { id: g.id, code: g.code, name: g.name, nature: g.nature, isSystem: g.isSystem };
    });
  },

  async createLedger(ctx: AuthedContext, input: CreateLedgerInput) {
    return prisma.$transaction(async (tx) => {
      await ensureChart(ctx, tx);
      if (!(await repo.findGroup(ctx.user.branchId, input.groupId, tx))) throw businessRule('GROUP_NOT_FOUND', 'Choose an account group.');
      if (await repo.findLedgerByCode(ctx.user.branchId, input.code, tx)) throw businessRule('DUPLICATE_CODE', `A ledger with code ${input.code} already exists.`);
      const l = await repo.createLedger({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'account_ledger', entityId: l.id, summary: `Added ledger ${l.name} (${l.code})` }, tx);
      return toLedger(l);
    });
  },

  async updateLedger(ctx: AuthedContext, id: string, input: UpdateLedgerInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findLedger(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Ledger');
      const { version, ...fields } = input;
      assertVersion('ledger', before, version);
      if (before.systemKey && ((fields.groupId && fields.groupId !== before.groupId) || fields.isActive === false)) {
        throw businessRule('SYSTEM_LEDGER', 'The day-end posting uses this ledger, so it stays active and in its group.');
      }
      if (fields.groupId && !(await repo.findGroup(ctx.user.branchId, fields.groupId, tx))) throw businessRule('GROUP_NOT_FOUND', 'Choose an account group.');
      const after = await repo.updateLedger(id, { ...fields, updatedBy: ctx.user.id }, version, tx).catch(() => {
        throw staleRecord('ledger');
      });
      await auditService.record(
        ctx,
        { action: 'update', entity: 'account_ledger', entityId: id, summary: `Edited ledger ${after.name}`, changes: diffChanges(before, after, ['name', 'groupId', 'cashOrBank', 'openingBalanceMinor', 'isActive']) },
        tx,
      );
      return toLedger(after);
    });
  },

  // ---- Vouchers ----

  async listVouchers(ctx: AuthedContext, query: ListVouchersQuery) {
    const { rows, total } = await repo.listVouchers(ctx.user.branchId, query, { from: query.from ? dayDate(query.from) : undefined, to: query.to ? dayDate(query.to) : undefined });
    return toPage(await toVouchers(ctx, rows), total, query);
  },

  async getVoucher(ctx: AuthedContext, id: string) {
    return toVoucher(ctx, await voucherOrThrow(ctx, id));
  },

  async createVoucher(ctx: AuthedContext, input: CreateVoucherInput) {
    if (input.voucherDate > (await today(ctx))) throw businessRule('DATE_IN_FUTURE', 'A voucher cannot be dated after today.');
    assertBalanced(input.lines);
    const voucher = await prisma.$transaction(async (tx) => {
      await ensureChart(ctx, tx);
      const ids = [...new Set(input.lines.map((l) => l.ledgerId))];
      const ledgers = await repo.ledgersByIds(ctx.user.branchId, ids, tx);
      if (ledgers.length !== ids.length) throw businessRule('LEDGER_NOT_FOUND', 'One of the ledgers was not found. Reload and choose again.');
      const inactive = ledgers.find((l) => !l.isActive);
      if (inactive) throw businessRule('LEDGER_INACTIVE', `${inactive.name} is no longer in use.`);
      assertTypeRule(input.type, input.lines, new Map(ledgers.map((l) => [l.id, l])));
      return postVoucher(ctx, { ...input, source: 'MANUAL' }, tx);
    });
    return toVoucher(ctx, voucher);
  },

  // A contra entry: a new voucher dated today with the lines swapped; the original is marked reversed.
  async reverseVoucher(ctx: AuthedContext, id: string, input: ReverseInput) {
    const day = await today(ctx);
    const reversal = await prisma.$transaction(async (tx) => {
      const original = await voucherOrThrow(ctx, id, tx);
      assertVersion('voucher', original, input.version);
      if (original.status === 'REVERSED') throw businessRule('VOUCHER_REVERSED', `${original.voucherNumber} has already been reversed.`);
      if (original.source === 'REVERSAL') throw businessRule('VOUCHER_IS_REVERSAL', 'This voucher reverses another one. Post a new voucher instead.');
      const reversal = await postVoucher(
        ctx,
        {
          type: original.type,
          voucherDate: day,
          narration: `Reversal of ${original.voucherNumber}: ${input.reason}`,
          lines: original.lines.map((l) => ({ ledgerId: l.ledgerId, debitMinor: l.creditMinor, creditMinor: l.debitMinor, note: l.note })),
          source: 'REVERSAL',
          reversalOfId: original.id,
        },
        tx,
      );
      const marked = await repo.markReversed(original.id, input.version, { reversedById: reversal.id, reversedAt: new Date(), reverseReason: input.reason, updatedBy: ctx.user.id }, tx);
      if (!marked) throw staleRecord('voucher');
      await auditService.record(ctx, { action: 'update', entity: 'account_voucher', entityId: original.id, summary: `Reversed ${original.voucherNumber} by ${reversal.voucherNumber}: ${input.reason}` }, tx);
      return reversal;
    });
    return toVoucher(ctx, reversal);
  },

  // ---- Day-end posting ----

  async dayEndPreview(ctx: AuthedContext, date: string) {
    await prisma.$transaction((tx) => ensureChart(ctx, tx));
    const posted = await repo.findDayEnd(ctx.user.branchId, dayDate(date));
    const draft = await dayEndDraft(ctx, date, prisma);
    const ledgers = await repo.ledgersByIds(ctx.user.branchId, draft.lines.map((l) => l.ledgerId));
    const names = new Map(ledgers.map((l) => [l.id, l.name]));
    return {
      date,
      posted: posted !== null,
      voucher: posted ? await toVoucher(ctx, posted) : null,
      collectedMinor: draft.collectedMinor,
      billedMinor: draft.billedMinor,
      lines: draft.lines.map((l) => ({ ...l, ledgerName: names.get(l.ledgerId) ?? '' })),
    };
  },

  // Once per date: a second post is refused while the first journal stands (reverse it to re-post).
  async postDayEnd(ctx: AuthedContext, date: string) {
    if (date >= (await today(ctx))) throw businessRule('DAY_NOT_OVER', 'Post a day once it is over: choose a date before today.');
    const voucher = await prisma.$transaction(async (tx) => {
      await ensureChart(ctx, tx);
      await repo.lock(`day-end:${ctx.user.branchId}:${date}`, tx);
      const existing = await repo.findDayEnd(ctx.user.branchId, dayDate(date), tx);
      if (existing) throw businessRule('DAY_END_POSTED', `${date} is already posted as ${existing.voucherNumber}. Reverse it first to post again.`);
      const draft = await dayEndDraft(ctx, date, tx);
      if (draft.lines.length === 0) throw businessRule('NOTHING_TO_POST', `There are no bills or collections on ${date}.`);
      return postVoucher(ctx, { type: 'JOURNAL', voucherDate: date, narration: `Day-end billing summary for ${date}`, lines: draft.lines, source: 'DAY_END', dayEndDate: date }, tx);
    });
    return toVoucher(ctx, voucher);
  },

  // ---- Reports ----

  async ledgerStatement(ctx: AuthedContext, ledgerId: string, range: RangeQuery) {
    assertRange(range);
    const ledger = await repo.findLedger(ctx.user.branchId, ledgerId);
    if (!ledger) throw notFound('Ledger');
    const from = dayDate(range.from);
    const [before, lines] = await Promise.all([repo.ledgerTotalsBefore(ledger.id, from), repo.ledgerLines(ledger.id, from, dayDate(range.to))]);
    const openingMinor = ledger.openingBalanceMinor + before.debitMinor - before.creditMinor;
    let balance = openingMinor;
    const entries = lines.map((l) => {
      balance += l.debitMinor - l.creditMinor;
      return {
        voucherId: l.voucher.id,
        voucherNumber: l.voucher.voucherNumber,
        voucherDate: isoDay(l.voucher.voucherDate),
        type: l.voucher.type,
        narration: l.voucher.narration,
        debitMinor: l.debitMinor,
        creditMinor: l.creditMinor,
        balanceMinor: balance,
      };
    });
    return {
      ledger: toLedger(ledger),
      from: range.from,
      to: range.to,
      openingMinor,
      debitMinor: entries.reduce((s, e) => s + e.debitMinor, 0),
      creditMinor: entries.reduce((s, e) => s + e.creditMinor, 0),
      closingMinor: balance,
      entries,
    };
  },

  async trialBalance(ctx: AuthedContext, asOn?: string) {
    const day = asOn ?? (await today(ctx));
    await prisma.$transaction((tx) => ensureChart(ctx, tx));
    const [ledgers, totals] = await Promise.all([repo.allLedgers(ctx.user.branchId), repo.totalsByLedger(ctx.user.branchId, dayDate(day))]);
    const moved = new Map(totals.map((t) => [t.ledgerId, Number(t.debit ?? 0) - Number(t.credit ?? 0)]));
    const rows = ledgers
      .map((l) => ({ l, balance: l.openingBalanceMinor + (moved.get(l.id) ?? 0) }))
      .filter(({ balance }) => balance !== 0)
      .map(({ l, balance }) => ({
        ledgerId: l.id,
        code: l.code,
        name: l.name,
        groupName: l.group.name,
        nature: l.group.nature,
        debitMinor: balance > 0 ? balance : 0,
        creditMinor: balance < 0 ? -balance : 0,
      }));
    return { asOn: day, rows, debitMinor: rows.reduce((s, r) => s + r.debitMinor, 0), creditMinor: rows.reduce((s, r) => s + r.creditMinor, 0) };
  },

  async dayBook(ctx: AuthedContext, date: string) {
    const day = dayDate(date);
    const vouchers = await toVouchers(ctx, await repo.vouchersBetween(ctx.user.branchId, day, day));
    const total = vouchers.reduce((s, v) => s + v.totalMinor, 0);
    return { date, vouchers, debitMinor: total, creditMinor: total };
  },

  async tallyExport(ctx: AuthedContext, range: RangeQuery) {
    assertRange(range);
    const [vouchers, hospital] = await Promise.all([repo.vouchersBetween(ctx.user.branchId, dayDate(range.from), dayDate(range.to)), settingsService.getHospitalSummary(ctx.user.hospitalId)]);
    await auditService.record(ctx, { action: 'read', entity: 'account_voucher', summary: `Exported ${vouchers.length} vouchers for Tally, ${range.from} to ${range.to}` });
    return { filename: `tally-vouchers-${range.from}-to-${range.to}.xml`, xml: tallyXml(vouchers, hospital.name) };
  },
};
