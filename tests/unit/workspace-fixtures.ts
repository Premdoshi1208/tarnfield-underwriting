/** A workspace on a real SQLite database, with a small hand-written seed, a pipeline that answers at once and a clock that can be read. */
import { DatabaseSync } from 'node:sqlite';
import type { ApiErrorBody, AuditEventsResponse, AuditVerifyResponse, DecisionResponse, LiveMessage, SubmissionResponse } from '../../src/shared/api';
import type {
  AgentId, AgentRun, Analysis, Decision, DocumentRecord, Fact, Issue, LossHistory, ParsedDocument, Role, RuleFinding, SubmissionDetail, SubmissionStatus, SubmissionSummary, SuggestedAction,
} from '../../src/shared/domain';
import { CURRENT_GUIDE } from '../../src/shared/guide';
import type { SeedCase, SeedIndex } from '../../src/shared/seed';
import type { Scenario } from '../../src/synthetic/types';
import type { AgentsModule, ModelGateway, PipelineInput } from '../../src/worker/contracts';
import type { AssetReader } from '../../src/worker/workspace/assets';
import { hashOf, sha256 } from '../../src/worker/workspace/canonical';
import { createWorkspace, resetWorkspace, type Platform, type WorkspaceContext } from '../../src/worker/workspace/context';
import { humanActor } from '../../src/worker/workspace/events';
import type { Modules } from '../../src/worker/workspace/modules';
import { policyIdempotencyKey, toPasSubmission } from '../../src/worker/workspace/policy-client';
import { PolicyAdministration } from '../../src/worker/workspace/policy-system';
import { api } from '../../src/worker/workspace/routes';
import type { SqlRow, SqlStore } from '../../src/worker/workspace/sql';

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

export const ANCHOR = '2026-12-30T22:00:00.000Z'; // a Wednesday
export const CREATED = '2027-01-14T23:00:00.000Z'; // a Thursday
export const RECEIVED = '2026-12-29T14:12:00.000Z';
export const PREPARED = '2026-12-29T15:03:00.000Z';

const ISSUES: Record<string, Pick<Issue, 'kind' | 'severity' | 'title' | 'brokerAsk'>> = {
  'missing:loss_runs': { kind: 'missing', severity: 'blocking', title: 'Loss runs are missing', brokerAsk: 'Loss runs for the last five years.' },
  'missing:sprinklers': { kind: 'missing', severity: 'material', title: 'Sprinkler protection is not stated', brokerAsk: 'Sprinkler protection at each location.' },
  'conflict:tiv': { kind: 'conflict', severity: 'material', title: 'Insured values do not match', brokerAsk: null },
};

const NO_LOSSES: LossHistory = {
  claims: [], periods: [],
  stats: { claimCount: 0, fiveYearCount: 0, totalIncurred: 0, fiveYearIncurred: 0, totalPaid: 0, openCount: 0, openReserve: 0, largest: null, yearsCovered: 0, gaps: [], latestValuation: null },
};

export const openIssue = (id: string): Issue =>
  ({ id, code: id.replace(':', '_'), ...ISSUES[id]!, detail: '', values: [], evidence: [], ruleIds: [], status: 'open', detectedBy: 'deterministic' });

export const fact = (key: 'named_insured' | 'declared_tiv', label: string, value: string | number, display: string): Fact =>
  ({ id: key, key, label, group: 'insured', valueType: typeof value === 'number' ? 'money' : 'text', value, display, status: 'found', confidence: 0.98, quality: 'high', sources: [], alternates: [], method: 'extraction_model', model: null });

const money = (value: number) => `$${value.toLocaleString('en-US')}`;

interface Findings {
  submissionId: string;
  version: number;
  createdAt: string;
  insured: string;
  tiv: number;
  issues: Issue[];
  documentIds: string[];
  action: SuggestedAction;
  /** Left out when only the insured value decides who may act. */
  authority?: Role | undefined;
  rules?: RuleFinding[] | undefined;
}

export const analysisOf = ({ submissionId, version, createdAt, insured, tiv, issues, documentIds, action, authority, rules = [] }: Findings): Analysis => ({
  id: `an-${submissionId}-v${version}`, submissionId, version, createdAt, trigger: 'initial', triggerDetail: 'First preparation after receipt.', guideVersion: CURRENT_GUIDE.version, status: 'complete',
  documentIds, businessClass: null, facts: [fact('named_insured', 'Named insured', insured, insured), fact('declared_tiv', 'Declared total insured value', tiv, money(tiv))], locations: [], losses: NO_LOSSES,
  totals: { scheduleTiv: tiv, scheduleStatedTiv: null, declaredTiv: tiv, tiv, building: null, contents: null, businessIncome: null, locationCount: 2, largestLocation: null, states: ['OH'], tivSource: [] },
  issues, rules, briefing: null, verification: null, duplicates: [], policyMatches: [], runId: `run-${submissionId}-v${version}`,
  recommendation: { action, summary: '', rationale: [], requiredAuthority: authority ?? (tiv > 20_000_000 ? 'senior_underwriter' : 'underwriter'), policyAction: action, modelAction: action, modelAgreed: true, nextSteps: [] },
  brokerDraft: issues.some((issue) => issue.brokerAsk && issue.status === 'open')
    ? { subject: `Information needed: ${insured}`, body: 'Please send the loss runs and the sprinkler details.', issueIds: issues.map((issue) => issue.id), generatedBy: 'model', model: '@cf/test', verification: { status: 'passed', notes: [] } }
    : null,
});

interface SeedPlan {
  id: string;
  insured: string;
  status: SubmissionStatus;
  tiv?: number;
  action?: SuggestedAction;
  authority?: Role;
  rules?: RuleFinding[];
  open?: string[];
  reply?: SeedCase['reply'];
}

export function seedCase({ id, insured, status, tiv, action, authority, rules, open = [], reply = null }: SeedPlan): SeedCase {
  const application: DocumentRecord = {
    id: `doc-${id}-application`, submissionId: id, filename: 'Application.pdf', mime: 'application/pdf', kind: 'pdf', bytes: 3, sha256: sha256(`${id} application`), receivedAt: RECEIVED,
    source: 'original', messageId: `msg-${id}-1`, classification: null, parseStatus: 'parsed', url: `/seed/files/${id}/application.pdf`,
  };
  const analysis = tiv !== undefined && action ? analysisOf({ submissionId: id, version: 1, createdAt: PREPARED, insured, tiv, issues: open.map(openIssue), documentIds: [application.id], action, authority, rules }) : null;
  const system = { kind: 'system' as const, id: 'tarnfield', name: 'Tarnfield', role: null };
  const decided = status === 'quoted';
  const summary: SubmissionSummary = {
    id, insured, industry: null, headquarters: null, broker: { company: 'Lakeshore Risk Partners', contact: 'Dana Whitfield', email: 'dana@lakeshore.example' }, subject: `${insured} submission`, preview: '',
    receivedAt: RECEIVED, dueAt: '2027-01-01T14:12:00.000Z', firstResponseAt: null, decidedAt: decided ? PREPARED : null, status, coverageLines: ['Property'], effectiveDate: '2027-03-01', tiv: tiv ?? null,
    locationCount: 2, states: ['OH'], assistantId: 'priya.raman', underwriterId: null, attachmentCount: 1, issues: { missing: 0, conflict: 0, uncertain: 0, attention: 0, blocking: 0, open: open.length },
    issueCodes: [], suggestion: action ?? null, requiredAuthority: null, decision: decided ? 'quote' : null, overridden: false, duplicateIds: [], origin: 'seed', touched: false, analysisVersion: analysis ? 1 : 0,
    guideVersion: analysis ? CURRENT_GUIDE.version : null, version: 4, updatedAt: PREPARED, featured: null,
  };
  return {
    summary, documents: [application], parsed: { [application.id]: text(`Application of ${insured}`) }, analyses: analysis ? [analysis] : [], runs: [], corrections: [], decisions: [], tasks: [], notes: [], reply,
    messages: [{ id: `msg-${id}-1`, submissionId: id, direction: 'inbound', status: 'received', from: 'Dana Whitfield <dana@lakeshore.example>', to: 'submissions@tarnfield.example', subject: summary.subject, body: 'Attached.', at: RECEIVED, documentIds: [application.id], simulated: true }],
    events: [
      { id: `evt-${id}-1`, at: RECEIVED, category: 'submission', type: 'submission.received', submissionId: id, insured, actor: system, summary: 'Submission received.', data: {} },
      ...(analysis ? [{ id: `evt-${id}-2`, at: PREPARED, category: 'agent' as const, type: 'analysis.recorded' as const, submissionId: id, insured, actor: system, summary: 'Version 1 recorded.', data: { analysisVersion: 1 } }] : []),
    ],
  };
}

export const INCOMPLETE = 'SUB-10479';
export const READY = 'SUB-10482';
export const LARGE = 'SUB-10483';
export const DISCREPANT = 'SUB-10484';
export const UNPREPARED = 'SUB-10485';
export const DECIDED = 'SUB-10470';

export const seedCases = (): SeedCase[] => [
  seedCase({
    id: INCOMPLETE, insured: 'Orrin Cold Storage', status: 'needs_info', tiv: 18_400_000, action: 'request_information', open: ['missing:loss_runs', 'missing:sprinklers'],
    reply: { from: 'Dana Whitfield <dana@lakeshore.example>', subject: 'Re: Information needed', body: 'The loss runs are attached. Both locations are fully sprinklered.', files: [{ filename: 'Loss runs.pdf', mime: 'application/pdf', bytes: 9, sha256: '', url: '/seed/files/SUB-10479/reply/loss-runs.pdf' }] },
  }),
  seedCase({ id: READY, insured: 'Delmar Print Works LLC', status: 'ready', tiv: 12_400_000, action: 'quote_review' }),
  seedCase({ id: LARGE, insured: 'Harbor Point Hotels LLC', status: 'ready', tiv: 34_000_000, action: 'consider_referral' }),
  seedCase({ id: DISCREPANT, insured: 'Kessler Furniture Co.', status: 'ready', tiv: 9_100_000, action: 'quote_review', open: ['conflict:tiv'] }),
  seedCase({ id: UNPREPARED, insured: 'Lakefront Self-Storage LLC', status: 'received' }),
  seedCase({ id: DECIDED, insured: 'Bayline Medical Offices', status: 'quoted', tiv: 7_000_000, action: 'quote_review' }),
];

/** The decided submission with everything the seed builder writes about it, including the record sent to the policy system. */
export function syncedCase(): SeedCase {
  const seed = seedCases().find(({ summary }) => summary.id === DECIDED)!;
  const { insured } = seed.summary;
  const [analysis] = seed.analyses;
  const decision = { id: 'dec-1', submissionId: DECIDED, type: 'quote', final: true, reason: 'Clean account.', at: PREPARED, decidedByName: 'Daniel Okafor', snapshot: { guideVersion: CURRENT_GUIDE.version } } as Decision;
  const body = toPasSubmission({ summary: seed.summary, analysis, decisions: [decision] } as unknown as SubmissionDetail);
  const idempotencyKey = policyIdempotencyKey(body);
  return {
    ...seed,
    decisions: [decision],
    policyAttempts: [{
      id: 'sync-1', submissionId: DECIDED, insured, at: PREPARED, attempt: 1, idempotencyKey, outcome: 'success', httpStatus: 201, latencyMs: 300, message: 'Record PAS-7410001 created.',
      request: { method: 'POST', url: 'https://policy.internal/pas/v1/submissions', headers: { 'idempotency-key': idempotencyKey }, body }, response: { PAS_REC_ID: 'PAS-7410001' },
    }],
    events: [
      ...seed.events.map((event) => (event.type === 'analysis.recorded' ? { ...event, data: { analysisVersion: 1, hash: hashOf(analysis) } } : event)),
      { id: `evt-${DECIDED}-3`, at: PREPARED, category: 'integration', type: 'policy.sync_succeeded', submissionId: DECIDED, insured, actor: { kind: 'system', id: 'tarnfield', name: 'Tarnfield', role: null }, summary: 'Record PAS-7410001 created.', data: { idempotencyKey } },
    ],
  };
}

function seedAssets(cases = seedCases()): AssetReader {
  const index: SeedIndex = { schema: 1, generatedAt: '2026-12-30T22:05:00.000Z', anchor: ANCHOR, summaries: cases.map((c) => c.summary), policyRecords: [], eventCounts: {}, baselineWeekly: [], models: {} };
  const files: Record<string, unknown> = { '/seed/index.json': index, ...Object.fromEntries(cases.map((c) => [`/seed/cases/${c.summary.id}.json`, c])) };
  return { json: async <T>(path: string) => structuredClone(files[path]) as T, bytes: async (path) => bytes(`file ${path}`) };
}

// ---------------------------------------------------------------------------
// Sibling modules
// ---------------------------------------------------------------------------

export const bytes = (content: string) => new TextEncoder().encode(content);
export const text = (content: string): ParsedDocument => ({ text: content, quality: 'native', warnings: [] });

export const AGENTS: AgentId[] = ['intake', 'extraction', 'reconciliation', 'appetite', 'briefing', 'broker', 'verification'];

export const newRun = (input: PipelineInput): AgentRun => ({
  id: input.runId, submissionId: input.submissionId, analysisVersion: input.version, trigger: input.trigger, triggerDetail: input.triggerDetail, mode: input.mode, status: 'running', startedAt: input.receivedAt, endedAt: null,
  durationMs: null, startedBy: input.startedBy, totals: { modelCalls: 3, cachedCalls: 1, toolCalls: 2, inputTokens: 0, outputTokens: 0, neurons: 1.5 },
  steps: AGENTS.map((agent) => ({ id: agent, agent, status: 'queued', startedAt: null, endedAt: null, durationMs: null, summary: '', handoff: '', evidenceCount: 0, toolCalls: [], modelCalls: [] })),
});

export const withStep = (run: AgentRun, agent: AgentId, status: 'running' | 'complete'): AgentRun =>
  ({ ...run, steps: run.steps.map((step) => (step.agent === agent ? { ...step, status, summary: `The ${agent} step is ${status}.` } : step)) });

/** Knows just enough about insurance to react to new documents, corrections and accepted issues. */
function findingsFrom(input: PipelineInput, createdAt: string): Analysis {
  const known = input.earlier.at(-1);
  const corrected = new Map(input.corrections.map((correction) => [correction.factId, correction]));
  const hasLossRuns = input.documents.some(({ record }) => /loss/i.test(record.filename));
  const before = known?.issues ?? [openIssue('missing:loss_runs')];
  const issues = before.map((issue): Issue => {
    const accepted = input.acceptedIssues[issue.id];
    if (accepted) return { ...issue, status: 'accepted', resolution: accepted };
    return hasLossRuns ? { ...issue, status: 'resolved' } : issue;
  });
  const tiv = (corrected.get('declared_tiv')?.newValue as number | undefined) ?? known?.totals.tiv ?? 5_000_000;
  const isBlocked = issues.some((issue) => issue.status === 'open' && issue.severity === 'blocking');
  const analysis = analysisOf({
    submissionId: input.submissionId, version: input.version, createdAt, insured: (known?.facts[0]?.value as string | undefined) ?? 'Prairie Paper Goods Inc.', tiv, issues,
    documentIds: input.documents.map(({ record }) => record.id), action: isBlocked ? 'request_information' : tiv > 20_000_000 ? 'consider_referral' : 'quote_review',
  });
  return {
    ...analysis, trigger: input.trigger, triggerDetail: input.triggerDetail, guideVersion: input.guide.version, runId: input.runId,
    facts: analysis.facts.map((item) => {
      const correction = corrected.get(item.id);
      return correction ? { ...item, value: correction.newValue, display: correction.newDisplay, status: 'corrected', correction } : item;
    }),
  };
}

type Pipeline = AgentsModule['runPipeline'];

export const promptPipeline: Pipeline = async (input, { onProgress, now }) => {
  let run = newRun(input);
  for (const agent of AGENTS) {
    run = withStep(run, agent, 'complete');
    await onProgress(run);
  }
  return { analysis: findingsFrom(input, now().toISOString()), run: { ...run, status: 'complete', endedAt: now().toISOString(), durationMs: 280 }, classifications: {} };
};

const GENERATED = { id: 'generated-1', reply: { body: 'Here are the loss runs.' } } as Scenario;
const EMAIL = { from: 'dana@lakeshore.example', fromName: 'Dana Whitfield', company: 'Lakeshore Risk Partners', to: 'submissions@tarnfield.example', subject: 'Prairie Paper Goods', body: 'New business.' };

const fakeModules = (runPipeline: Pipeline): Modules => ({
  documents: {
    parseDocument: async ({ filename, bytes: content }) => {
      const read = new TextDecoder().decode(content);
      if (read.startsWith('damaged')) return { ok: false, kind: 'pdf', code: 'malformed', message: 'The file is damaged. Ask for a new copy.' };
      return filename.endsWith('.pdf') ? { ok: true, kind: 'pdf', mime: 'application/pdf', doc: text(read) } : { ok: false, kind: null, code: 'unsupported_type', message: 'Pictures are not supported.' };
    },
    parseEmail: async ({ subject, body }) => text(`${subject}\n${body}`),
  },
  agents: {
    runPipeline,
    answerQuestion: async () => ({ answered: true, statements: [{ text: 'Yes.', cites: ['T:tiv'] }], sources: [], toolCalls: [], model: '@cf/test', modelCalls: [] }),
    searchGuide: async (...asked) => (await import('../../src/worker/agents')).searchGuide(...asked),
  },
  ai: {
    open: async () => ({}) as ModelGateway, usage: async () => ({ workspace: 12, network: 12, global: 40 }), limits: { workspace: 2_500, network: 5_000, global: 9_000 },
    forgetOldAnswers: async () => undefined,
  },
  synthetic: {
    scenario: async () => GENERATED,
    submission: async () => ({ scenarioId: GENERATED.id, email: EMAIL, files: [{ filename: 'Application.pdf', mime: 'application/pdf', bytes: bytes('application'), docClass: 'application' }] }),
    reply: async () => ({ scenarioId: GENERATED.id, email: { ...EMAIL, subject: 'Re: Prairie Paper Goods', body: 'Here are the loss runs.' }, files: [{ filename: 'Loss runs.pdf', mime: 'application/pdf', bytes: bytes('losses'), docClass: 'loss_run' }] }),
  },
  reporting: () => import('../../src/worker/reporting'),
});

// ---------------------------------------------------------------------------
// Platform
// ---------------------------------------------------------------------------

function memoryDatabase(): SqlStore {
  const database = new DatabaseSync(':memory:');
  let depth = 0;
  return {
    query: <T extends SqlRow>(sql: string, ...params: Array<string | number | null | Uint8Array>) => database.prepare(sql).all(...params) as T[],
    run: (sql, ...params) => void database.prepare(sql).run(...params),
    transaction: (work) => {
      const level = `level_${(depth += 1)}`;
      database.exec(`SAVEPOINT ${level}`);
      try {
        return work();
      } catch (error) {
        database.exec(`ROLLBACK TO ${level}`);
        throw error;
      } finally {
        database.exec(`RELEASE ${level}`);
        depth -= 1;
      }
    },
  };
}

interface RequestOptions {
  as?: string;
  json?: unknown;
  form?: FormData;
  key?: string;
}

type Answer<T> = { status: number; body: T & Partial<ApiErrorBody>; response: Response };

export const EVER = new Date('2999-01-01T00:00:00.000Z');

/** A workspace with a clock that moves on by a second whenever somebody looks at it. */
export class TestWorkspace {
  current!: WorkspaceContext;
  readonly sent: LiveMessage[] = [];
  readonly sql = memoryDatabase();
  readonly pas = new PolicyAdministration(memoryDatabase(), { random: () => 0, wait: async () => undefined });
  readonly platform: Platform;
  wakeUps = 0;
  private clock: number;

  constructor(createdAt: string, pipeline: Pipeline, cases?: SeedCase[]) {
    this.clock = Date.parse(createdAt) - 1_000;
    this.platform = {
      sql: this.sql, assets: seedAssets(cases), modules: fakeModules(pipeline), publicId: 'WS-TEST',
      policySystem: {
        fetch: (url, init) => this.pas.handle(new Request(url, init)),
        reset: async (records) => this.pas.reset(records),
        failureMode: async () => this.pas.failureMode(),
        setFailureMode: async (mode) => this.pas.setFailureMode(mode),
      },
      now: () => new Date((this.clock += 1_000)),
      send: (message) => void this.sent.push(message),
      wake: () => void (this.wakeUps += 1),
    };
  }

  static async create({ createdAt = CREATED, pipeline = promptPipeline, cases }: { createdAt?: string; pipeline?: Pipeline; cases?: SeedCase[] } = {}): Promise<TestWorkspace> {
    const app = new TestWorkspace(createdAt, pipeline, cases);
    app.current = await createWorkspace(app.platform);
    return app;
  }

  async call<T>(method: string, path: string, { as = 'priya.raman', json, form, key }: RequestOptions = {}): Promise<Answer<T>> {
    const request = new Request(`https://tarnfield.test/api${path}`, { method, headers: { 'x-persona': as, ...(key ? { 'idempotency-key': key } : {}) }, body: form ?? (json === undefined ? undefined : JSON.stringify(json)) });
    const response = await api.fetch(request, {
      workspace: this.current,
      reset: async (person) => (this.current = await resetWorkspace(this.current, humanActor(person))),
    });
    const isJson = response.headers.get('content-type')?.startsWith('application/json');
    return { status: response.status, body: (isJson ? await response.clone().json() : {}) as Answer<T>['body'], response };
  }

  get = <T>(path: string, options?: RequestOptions) => this.call<T>('GET', path, options);
  post = <T>(path: string, json: unknown = {}, options?: RequestOptions) => this.call<T>('POST', path, { json, ...options });

  async detail(id: string, as?: string): Promise<SubmissionResponse> {
    return (await this.get<SubmissionResponse>(`/submissions/${id}`, { as })).body;
  }

  /** What the object's alarm does. */
  settle = () => this.current.runs.drain(EVER);

  /** Lets time pass. */
  wait = (ms: number) => void (this.clock += ms);

  events = async (id?: string) => (await this.get<AuditEventsResponse>(id ? `/submissions/${id}/events` : '/audit/events?limit=500')).body.events;
  verify = async () => (await this.get<AuditVerifyResponse>('/audit/verify')).body;
  rows = (table: string) => this.sql.query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)[0]!.n;
}

/** The request a person sends after reading the submission as it is now. */
export async function decide(app: TestWorkspace, id: string, as: string, changes: Record<string, unknown> = {}, key: string = crypto.randomUUID()): Promise<Answer<DecisionResponse>> {
  const { summary, analysis } = await app.detail(id, as);
  const request = { type: 'quote', reason: 'Good account with steady margins.', analysisVersion: analysis?.version ?? 1, submissionVersion: summary.version, confirmed: true, ...changes };
  return app.post<DecisionResponse>(`/submissions/${id}/decision`, request, { as, key });
}

export function upload(part: string, content: unknown, files: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set(part, JSON.stringify(content));
  for (const [name, body] of Object.entries(files)) form.append('files', new File([body], name));
  return form;
}

/** The letter as the person sees it: the generated one, or a draft that somebody saved. */
export async function letterFor(app: TestWorkspace, id: string) {
  const { analysis, messages } = await app.detail(id);
  const saved = messages.find((message) => message.status === 'draft');
  const { subject, body } = saved ?? analysis!.brokerDraft!;
  return { subject, body, analysisVersion: analysis!.version, draftSavedAt: saved?.at ?? null };
}

export const approveRequest = async (app: TestWorkspace, id: string, changes: Record<string, unknown> = {}) =>
  app.post<SubmissionResponse>(`/submissions/${id}/broker-draft/approve`, { ...(await letterFor(app, id)), ...changes });
