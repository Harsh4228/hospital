import { auditService } from '../../audit/index.ts';
import { AppError, businessRule } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { env } from '../../config/env.ts';
import { ipdService } from '../ipd/index.ts';
import { labService } from '../lab/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { aiProvider, aiModel } from './ai.provider.ts';
import { aiRepository as repo } from './ai.repository.ts';
import {
  consultDraft,
  consultDraftSchema,
  dischargeDraft,
  dischargeDraftSchema,
  labExplanation,
  labExplanationSchema,
  type AiFeature,
  type ConsultNoteDraftInput,
  type LabExplanationDraftInput,
  type ListRequestsQuery,
  type UsageQuery,
} from './ai.schemas.ts';

// AI helpers (decision 0021). Every answer is a draft a clinician reviews and accepts in the
// owning module's own form: nothing here writes to a clinical record. Prompts carry only the
// minimum: age, sex and clinical facts, never a name, phone, address, MRN or ID number. Neither
// the prompt nor the answer is logged or stored; ai_request_log keeps counts and timings only.

const DAY = 86_400_000;
const MAX_LAB_ORDERS = 5;

const SYSTEM_CLINICAL =
  'You help doctors in an Indian hospital draft documents. Use only the facts given. Do not invent findings, doses or results; where a fact is missing, leave that part short or say "not recorded". Write plainly, as a doctor would in a medical record. The doctor will review and edit your draft before it is used.';

export const AI_OFF_MESSAGE = 'AI helpers are off. An admin can turn them on with AI_FEATURES_ENABLED and ANTHROPIC_API_KEY.';

// Checked before anything is gathered or sent.
function assertEnabled() {
  if (!aiProvider.enabled) throw new AppError(409, 'AI_FEATURES_OFF', AI_OFF_MESSAGE, null);
}

// Full years on a day, from YYYY-MM-DD strings.
export function ageOn(dateOfBirth: string | null | undefined, day: string) {
  if (!dateOfBirth) return null;
  const [by, bm, bd] = dateOfBirth.slice(0, 10).split('-').map(Number) as [number, number, number];
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const SEX_WORDS: Record<string, string> = { MALE: 'male', FEMALE: 'female', OTHER: 'other' };

// "45-year-old female": the only patient identity a prompt carries.
export function patientLine(patient: { gender?: string | null; dateOfBirth?: string | null } | null, day: string) {
  if (!patient) return 'Patient: age and sex not given.';
  const age = ageOn(patient.dateOfBirth, day);
  const sex = patient.gender ? SEX_WORDS[patient.gender] ?? 'sex not recorded' : 'sex not recorded';
  return `Patient: ${age === null ? 'age not recorded' : `${age} years`}, ${sex}.`;
}

// Removes phone numbers and long ID-like digit runs a doctor may have typed into free text.
export function scrubIdentifiers(text: string) {
  return text
    .replace(/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[number removed]')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[number removed]');
}

function parseAnswer<T>(text: string, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }): T {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'The AI draft could not be read. Try again.', null);
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError(502, 'AI_PROVIDER_ERROR', 'The AI draft could not be read. Try again.', null);
  return parsed.data;
}

async function hospitalDay(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return { timezone, day: todayIn(timezone) };
}

interface Run<T> {
  feature: AiFeature;
  patientId: string | null;
  sourceId: string | null;
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  parse: (text: string) => T;
  summary: string;
}

// Sends one prompt, records the use (counts and timing, no content) and audits it.
async function run<T>(ctx: AuthedContext, r: Run<T>) {
  const started = Date.now();
  let status: 'SUCCEEDED' | 'FAILED' = 'FAILED';
  let errorCode: string | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let model = aiProvider.driver.model || aiModel();
  try {
    const answer = await aiProvider.complete({ system: r.system, prompt: r.prompt, schema: r.schema });
    inputTokens = answer.inputTokens;
    outputTokens = answer.outputTokens;
    model = answer.model;
    const draft = r.parse(answer.text);
    status = 'SUCCEEDED';
    return { draft, model };
  } catch (error) {
    errorCode = error instanceof AppError ? error.code : 'AI_PROVIDER_ERROR';
    if (error instanceof AppError) throw error;
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service returned an error. Try again.', null);
  } finally {
    const log = await repo.createLog({
      hospitalId: ctx.user.hospitalId,
      branchId: ctx.user.branchId,
      feature: r.feature,
      userId: ctx.user.id,
      patientId: r.patientId,
      sourceId: r.sourceId,
      model,
      status,
      errorCode,
      inputTokens,
      outputTokens,
      latencyMs: Date.now() - started,
      createdBy: ctx.user.id,
      updatedBy: ctx.user.id,
    });
    await auditService.record(ctx, {
      action: 'create',
      entity: 'ai_request',
      entityId: log.id,
      patientId: r.patientId,
      summary: `${r.summary} (${status === 'SUCCEEDED' ? 'draft made' : 'failed'})`,
    });
  }
}

const isoDay = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

export const aiService = {
  status() {
    return {
      enabled: aiProvider.enabled,
      // Says why it is off, without exposing the key.
      reason: aiProvider.enabled ? null : !env.AI_FEATURES_ENABLED ? 'AI_FEATURES_ENABLED is off' : 'ANTHROPIC_API_KEY is not set',
      model: aiProvider.enabled ? aiProvider.driver.model : null,
    };
  },

  // Facts from the admission, its notes, medication chart and verified lab results.
  async dischargeSummaryDraft(ctx: AuthedContext, admissionId: string) {
    assertEnabled();
    const { day } = await hospitalDay(ctx);
    const { data: admission } = await ipdService.getAdmission(ctx, admissionId);
    const [patient, notes, meds, labs] = await Promise.all([
      patientsService.brief(ctx, admission.patientId),
      ipdService.listNotes(ctx, admissionId),
      ipdService.listMedications(ctx, admissionId),
      labService.listOrders(ctx, { page: 1, pageSize: MAX_LAB_ORDERS, patientId: admission.patientId, status: 'VERIFIED', from: isoDay(admission.admittedAt) ?? undefined } as never),
    ]);
    const labDetails = await Promise.all(labs.data.slice(0, MAX_LAB_ORDERS).map((o: { id: string }) => labService.getOrder(ctx, o.id)));

    const admittedDay = isoDay(admission.admittedAt)!;
    const stayDays = Math.max(1, Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${admittedDay}T00:00:00Z`)) / DAY) + 1);
    const lines = [
      patientLine(patient, day),
      `Admitted ${stayDays === 1 ? 'today' : `${stayDays - 1} days ago`} (source: ${admission.source}), department: ${admission.departmentName ?? 'not recorded'}.`,
      `Reason for admission: ${admission.reason ?? 'not recorded'}.`,
      '',
      'Clinical notes (oldest first):',
      ...notes.data.filter((n) => !n.isEnteredInError).map((n) => `- [${isoDay(n.createdAt)} ${n.kind}] ${scrubIdentifiers(n.note)}`),
      '',
      'Medication orders:',
      ...meds.data.map((m) => `- ${m.medicine} ${m.dose ?? ''} ${m.route ?? ''} ${m.frequency ?? ''}${m.isStopped ? ' (stopped)' : ' (active)'}`.replace(/\s+/g, ' ').trimEnd()),
      '',
      'Verified lab results:',
      ...labDetails.flatMap((o) =>
        o.items.flatMap((i) => i.results.map((res) => `- ${isoDay(o.verifiedAt)} ${i.testName}: ${res.parameterName} ${res.value}${res.unit ? ` ${res.unit}` : ''}${res.flag && res.flag !== 'NORMAL' ? ` (${res.flag})` : ''}${res.referenceRange ? ` [ref ${res.referenceRange}]` : ''}`)),
      ),
    ];
    const prompt = `${lines.join('\n')}\n\nDraft a discharge summary with: final diagnosis, treatment given during the stay, condition at discharge, follow-up advice, and medicines to continue at home.`;
    const { draft, model } = await run(ctx, {
      feature: 'DISCHARGE_SUMMARY',
      patientId: admission.patientId,
      sourceId: admissionId,
      system: SYSTEM_CLINICAL,
      prompt,
      schema: dischargeDraftSchema,
      parse: (t) => parseAnswer(t, dischargeDraft),
      summary: `Drafted a discharge summary for admission ${admission.admissionNumber} with AI`,
    });
    return { draft, model, isDraft: true as const };
  },

  async consultNoteDraft(ctx: AuthedContext, input: ConsultNoteDraftInput) {
    assertEnabled();
    const { day } = await hospitalDay(ctx);
    const patient = input.patientId ? await patientsService.brief(ctx, input.patientId) : null;
    const prompt = `${patientLine(patient, day)}\n\nConsultation note as typed by the doctor:\n"""\n${scrubIdentifiers(input.text)}\n"""\n\nSplit it into: presenting complaints, examination findings, diagnosis (provisional is fine), and advice. Keep the doctor's own words where possible; leave a part empty if the note says nothing about it.`;
    const { draft, model } = await run(ctx, {
      feature: 'CONSULT_NOTE',
      patientId: input.patientId,
      sourceId: null,
      system: SYSTEM_CLINICAL,
      prompt,
      schema: consultDraftSchema,
      parse: (t) => parseAnswer(t, consultDraft),
      summary: 'Structured a consultation note with AI',
    });
    return { draft, model, isDraft: true as const };
  },

  async labExplanationDraft(ctx: AuthedContext, input: LabExplanationDraftInput) {
    assertEnabled();
    const { day } = await hospitalDay(ctx);
    const order = await labService.getOrder(ctx, input.labOrderId);
    if (order.status !== 'VERIFIED') throw businessRule('LAB_NOT_VERIFIED', 'Only a verified lab report can be explained.');
    const results = order.items.flatMap((i) =>
      i.results.map((r) => `- ${i.testName}: ${r.parameterName} ${r.value}${r.unit ? ` ${r.unit}` : ''}${r.referenceRange ? ` (normal ${r.referenceRange})` : ''}${r.flag && r.flag !== 'NORMAL' ? `, flagged ${r.flag}` : ''}`),
    );
    const language = input.language === 'hi' ? 'Hindi (Devanagari script)' : 'English';
    const prompt = `${patientLine(order.patient, day)}\n\nVerified lab report:\n${results.join('\n')}\n\nExplain these results to the patient in simple ${language}, in a few short paragraphs. Say which values are outside the normal range and what that commonly means, without making a diagnosis. End by advising them to discuss the report with their doctor.`;
    const { draft, model } = await run(ctx, {
      feature: 'LAB_EXPLANATION',
      patientId: order.patientId,
      sourceId: order.id,
      system: 'You explain verified lab reports to patients of an Indian hospital in plain, calm language. Use only the results given. Never diagnose or suggest medicines. A clinician reviews your explanation before the patient sees it.',
      prompt,
      schema: labExplanationSchema,
      parse: (t) => parseAnswer(t, labExplanation),
      summary: `Drafted a patient explanation of lab order ${order.orderNumber} with AI`,
    });
    return { draft: { ...draft, language: input.language }, model, isDraft: true as const };
  },

  async listRequests(ctx: AuthedContext, query: ListRequestsQuery) {
    const { timezone } = await hospitalDay(ctx);
    const range = {
      start: query.from ? dayRangeIn(timezone, query.from).start : undefined,
      end: query.to ? dayRangeIn(timezone, query.to).end : undefined,
    };
    const { rows, total } = await repo.listLogs(ctx.user.branchId, query, range);
    return toPage(
      rows.map((r) => ({
        id: r.id,
        feature: r.feature,
        userId: r.userId,
        patientId: r.patientId,
        sourceId: r.sourceId,
        model: r.model,
        status: r.status,
        errorCode: r.errorCode,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        latencyMs: r.latencyMs,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      query,
    );
  },

  // Uses per day and feature; the last 30 days unless a range is given.
  async usage(ctx: AuthedContext, query: UsageQuery) {
    const { timezone, day } = await hospitalDay(ctx);
    const to = query.to ?? day;
    const from = query.from ?? new Date(Date.parse(`${to}T00:00:00Z`) - 29 * DAY).toISOString().slice(0, 10);
    if (from > to) throw businessRule('INVALID_RANGE', 'The start date is after the end date.');
    const rows = await repo.usageByDay(ctx.user.branchId, timezone, dayRangeIn(timezone, from).start, dayRangeIn(timezone, to).end);
    const days = rows.map((r) => ({
      day: r.day,
      feature: r.feature as AiFeature,
      count: Number(r.count),
      failed: Number(r.failed),
      inputTokens: Number(r.inputTokens ?? 0),
      outputTokens: Number(r.outputTokens ?? 0),
    }));
    const totals = (['DISCHARGE_SUMMARY', 'CONSULT_NOTE', 'LAB_EXPLANATION'] as const).map((feature) => {
      const mine = days.filter((d) => d.feature === feature);
      return {
        feature,
        count: mine.reduce((s, d) => s + d.count, 0),
        failed: mine.reduce((s, d) => s + d.failed, 0),
        inputTokens: mine.reduce((s, d) => s + d.inputTokens, 0),
        outputTokens: mine.reduce((s, d) => s + d.outputTokens, 0),
      };
    });
    return { from, to, totals, days };
  },
};
