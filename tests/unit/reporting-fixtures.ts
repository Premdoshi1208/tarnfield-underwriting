/** Fictional cases used by the reporting and policy system tests. */
import { createHash } from 'node:crypto';
import type {
  AgentRun, Analysis, AuditEvent, ChainVerification, ClaimRow, Decision, DecisionType, DocClass, DocumentRecord, EventCategory, EventType, Fact,
  FactCorrection, FactGroup, FactKey, FactValue, FactValueType, GuideVersion, Issue, LocationRow, LossHistory, LossPeriod, Message, Person, RuleFinding,
  RuleOutcome, SourceRef, SubmissionDetail, SubmissionStatus, SubmissionSummary, SuggestedAction,
} from '../../src/shared/domain';
import { CURRENT_GUIDE } from '../../src/shared/guide';
import { formatDate, formatFactValue } from '../../src/shared/format';
import { personById } from '../../src/shared/people';

export const GENERATED_AT = '2026-12-30T14:03:00.000Z';
export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
export const GUIDE: GuideVersion = { ...CURRENT_GUIDE, contentHash: sha256(JSON.stringify(CURRENT_GUIDE.rules)) };

export function person(id: string): Person {
  const found = personById(id);
  if (!found) throw new Error(`No such person: ${id}`);
  return found;
}

// ---- Documents and sources --------------------------------------------------

const MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', txt: 'text/plain', email: 'message/rfc822' };

export function document(submissionId: string, n: number, filename: string, docClass: DocClass, source: DocumentRecord['source'] = 'original', receivedAt = '2026-12-28T14:14:00.000Z'): DocumentRecord {
  const kind = filename.endsWith('.xlsx') ? 'xlsx' : filename.endsWith('.csv') ? 'csv' : filename.startsWith('Email') ? 'email' : 'pdf';
  return {
    id: `${submissionId}-doc-${n}`, submissionId, filename, mime: MIME[kind], kind, bytes: 48_000 + n * 1_311, sha256: sha256(`${submissionId}/${filename}`), receivedAt, source,
    messageId: `${submissionId}-msg-1`,
    classification: { docClass, probability: 0.98, probabilities: { [docClass]: 0.98 }, method: 'model', model: '@cf/cloudflare/clef-flash' },
    parseStatus: 'parsed', pageCount: kind === 'pdf' ? 2 : undefined, textQuality: 'native', url: `/api/documents/${submissionId}-doc-${n}/file`,
  };
}

export function page(doc: DocumentRecord, pageNumber: number, quote: string): SourceRef {
  return { docId: doc.id, filename: doc.filename, kind: doc.kind, quote, page: pageNumber };
}

export function cell(doc: DocumentRecord, address: string, quote: string, sheet = 'SOV'): SourceRef {
  return { docId: doc.id, filename: doc.filename, kind: doc.kind, quote, sheet, cell: address };
}

export function fact(key: FactKey, label: string, group: FactGroup, valueType: FactValueType, value: FactValue, source: SourceRef | null, extra: Partial<Fact> = {}): Fact {
  return {
    id: key, key, label, group, valueType, value, display: formatFactValue(valueType, value), status: value === null ? 'missing' : 'found',
    confidence: value === null ? null : 0.97, quality: value === null ? 'low' : 'high', sources: source ? [source] : [], alternates: [],
    method: 'extraction_model', model: '@cf/cloudflare/clairic-flash', ...extra,
  };
}

// ---- Exposure and losses ------------------------------------------------------

type Values = [building: number, contents: number, businessIncome: number];

export function location(doc: DocumentRecord, n: number, name: string, address: string, state: string, values: Values, extra: Partial<LocationRow> = {}): LocationRow {
  const [building, contents, businessIncome] = values;
  return {
    id: `loc-${n}`, number: n, name, address: address.split(', ')[0]!, city: address.split(', ')[1] ?? null, state, zip: address.split(' ').at(-1) ?? null,
    building, contents, businessIncome, statedTotal: building + contents + businessIncome, computedTotal: building + contents + businessIncome,
    construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1998, stories: 1, squareFeet: 62_000, occupancy: 'Printing plant', sprinklers: 'full',
    alarm: 'Central station', coastMiles: null, floodZone: 'X', roofYear: 2018, sources: { statedTotal: cell(doc, `I${n + 4}`, String(building + contents + businessIncome)), sprinklers: cell(doc, `K${n + 4}`, 'Yes') }, confidence: 0.99, ...extra,
  };
}

export function claim(doc: DocumentRecord, n: number, claimNumber: string, dateOfLoss: string, description: string, paid: number, reserved = 0, extra: Partial<ClaimRow> = {}): ClaimRow {
  return {
    id: `claim-${n}`, claimNumber, dateOfLoss, line: 'Property', description, cause: null, paid, reserved, incurred: paid + reserved,
    status: reserved > 0 ? 'open' : 'closed', carrier: 'Harbor Mutual Insurance', source: page(doc, 1, `${claimNumber} ${description}`), verified: true, ...extra,
  };
}

export function period(doc: DocumentRecord, carrier: string, policyNumber: string, from: string, to: string, valuationDate: string, claims: ClaimRow[]): LossPeriod {
  return {
    carrier, policyNumber, from, to, valuationDate, printedCount: claims.length, printedIncurred: claims.reduce((sum, c) => sum + (c.incurred ?? 0), 0),
    source: page(doc, 1, `Policy period ${formatDate(from, 'numeric')} to ${formatDate(to, 'numeric')}`),
  };
}

/** One carrier for the whole five years, unless periods are given. */
export function lossHistory(doc: DocumentRecord, claims: ClaimRow[], { periods, ...stats }: Partial<LossHistory['stats']> & { periods?: LossPeriod[] } = {}): LossHistory {
  const sum = (pick: (c: ClaimRow) => number | null) => claims.reduce((total, c) => total + (pick(c) ?? 0), 0);
  const open = claims.filter((c) => c.status === 'open');
  const largest = [...claims].sort((a, b) => (b.incurred ?? 0) - (a.incurred ?? 0))[0];
  return {
    claims,
    periods: periods ?? [period(doc, 'Harbor Mutual Insurance', 'HMP-4471902', '2022-03-01', '2027-03-01', '2026-12-05', claims)],
    stats: {
      claimCount: claims.length, fiveYearCount: claims.length, totalIncurred: sum((c) => c.incurred), fiveYearIncurred: sum((c) => c.incurred), totalPaid: sum((c) => c.paid),
      openCount: open.length, openReserve: open.reduce((t, c) => t + (c.reserved ?? 0), 0),
      largest: largest ? { claimId: largest.id, incurred: largest.incurred ?? 0, description: largest.description } : null,
      yearsCovered: 5, gaps: [], latestValuation: '2026-12-05', ...stats,
    },
  };
}

// ---- Issues and rules ----------------------------------------------------------

export function issue(id: string, kind: Issue['kind'], severity: Issue['severity'], title: string, detail: string, extra: Partial<Issue> = {}): Issue {
  return { id, code: id.split(':')[0]!, kind, severity, title, detail, values: [], evidence: [], ruleIds: [], brokerAsk: null, status: 'open', detectedBy: 'deterministic', ...extra };
}

/** One finding per guide rule. Rules not named are satisfied, or not applicable for reference text. */
export function findings(named: Record<string, { outcome: RuleOutcome; explanation: string; inputs?: Record<string, string>; evidence?: SourceRef[] }>, guide: GuideVersion = GUIDE): RuleFinding[] {
  return guide.rules.map((rule) => {
    const known = named[rule.id];
    return {
      ruleId: rule.id, guideVersion: guide.version, title: rule.title, section: rule.section, effect: rule.effect,
      outcome: known?.outcome ?? (rule.evaluation === 'reference' ? 'not_applicable' : 'satisfied'),
      explanation: known?.explanation ?? 'Checked against the file. Nothing found.', method: rule.evaluation === 'judgement' ? 'model_judgement' : 'deterministic',
      probability: rule.evaluation === 'judgement' ? { triggered: 0.96, undetermined: 0.5, satisfied: 0.03, not_applicable: 0.03 }[known?.outcome ?? 'satisfied'] : undefined,
      model: rule.evaluation === 'judgement' ? '@cf/cloudflare/clef-flash' : undefined, inputs: known?.inputs, evidence: known?.evidence ?? [], factIds: [],
    };
  });
}

// ---- A whole submission -----------------------------------------------------------

export interface CaseSpec {
  id: string;
  insured: string;
  industry: string;
  headquarters: string;
  operations: string;
  broker: SubmissionSummary['broker'];
  status: SubmissionStatus;
  effectiveDate: string | null;
  assistantId?: string;
  underwriterId?: string;
  documents: DocumentRecord[];
  locations: LocationRow[];
  losses: LossHistory;
  declaredTiv?: number | null;
  issues?: Issue[];
  rules: Parameters<typeof findings>[0];
  action: SuggestedAction;
  summary: string;
  rationale: Array<{ text: string; cites: string[]; weak?: boolean }>;
  nextSteps?: string[];
  requiredAuthority?: Person['role'];
  modelAction?: SuggestedAction | null;
  corrections?: FactCorrection[];
  extraFacts?: Fact[];
  messages?: Message[];
  /** The current analysis. Corrections and accepted issues lead to new versions, so a file with any is past the first. */
  prepared?: { version: number; at: string };
}

export function buildAnalysis(spec: CaseSpec): Analysis {
  const { version, at } = spec.prepared ?? { version: 1, at: '2026-12-28T14:21:40.000Z' };
  const application = spec.documents[0]!;
  const tiv = spec.locations.reduce((total, l) => total + l.computedTotal, 0);
  const total = (field: 'building' | 'contents' | 'businessIncome') => spec.locations.reduce((t, l) => t + (l[field] ?? 0), 0);
  const largest = [...spec.locations].sort((a, b) => b.computedTotal - a.computedTotal)[0];
  const declaredTiv = spec.declaredTiv === undefined ? tiv : spec.declaredTiv;
  const facts = [
    fact('named_insured', 'Named insured', 'insured', 'text', spec.insured, page(application, 1, `Named insured: ${spec.insured}`)),
    fact('mailing_address', 'Mailing address', 'insured', 'text', `1180 Linden Avenue, ${spec.headquarters} 45410`, page(application, 1, `Mailing address: 1180 Linden Avenue, ${spec.headquarters} 45410`)),
    fact('entity_type', 'Entity type', 'insured', 'text', 'Limited liability company', page(application, 1, 'Entity: Limited liability company')),
    fact('year_established', 'Year established', 'insured', 'text', '1994', page(application, 1, 'Year established: 1994')),
    fact('business_description', 'Business description', 'insured', 'text', spec.operations, page(application, 1, spec.operations)),
    fact('naics', 'NAICS code', 'insured', 'text', '323111', page(application, 1, 'NAICS: 323111')),
    fact('annual_revenue', 'Annual revenue', 'insured', 'money', 24_600_000, page(application, 1, 'Annual revenue: $24,600,000')),
    fact('employees', 'Employees', 'insured', 'count', 118, page(application, 1, 'Employees: 118')),
    fact('effective_date', 'Requested effective date', 'coverage', 'date', spec.effectiveDate, spec.effectiveDate ? page(application, 1, `Proposed effective date: ${spec.effectiveDate}`) : null),
    fact('expiration_date', 'Expiration date', 'coverage', 'date', spec.effectiveDate && `${Number(spec.effectiveDate.slice(0, 4)) + 1}${spec.effectiveDate.slice(4)}`, page(application, 1, 'Policy term: 12 months')),
    fact('gl_each_occurrence', 'General liability, each occurrence', 'coverage', 'money', 1_000_000, page(application, 2, 'Each occurrence: $1,000,000')),
    fact('gl_general_aggregate', 'General liability, aggregate', 'coverage', 'money', 2_000_000, page(application, 2, 'General aggregate: $2,000,000')),
    fact('property_deductible', 'Property deductible', 'coverage', 'money', 25_000, page(application, 2, 'Deductible: $25,000')),
    fact('current_carrier', 'Current carrier', 'coverage', 'text', 'Harbor Mutual Insurance', page(application, 2, 'Current carrier: Harbor Mutual Insurance')),
    fact('declared_tiv', 'Total insured value on the application', 'exposure', 'money', declaredTiv, declaredTiv === null ? null : page(application, 2, `Total insured value: ${formatFactValue('money', declaredTiv)}`)),
    fact('application_signed_date', 'Application signed', 'insured', 'date', '2026-12-18', page(application, 2, 'Signed 12/18/2026')),
    ...(spec.extraFacts ?? []),
  ].map((f) => {
    const correction = spec.corrections?.find((c) => c.factId === f.id);
    return correction ? { ...f, value: correction.newValue, display: correction.newDisplay, status: 'corrected' as const, method: 'human' as const, correction, original: { value: f.value, display: f.display, sources: f.sources, confidence: f.confidence } } : f;
  });
  const issues = spec.issues ?? [];
  return {
    id: `${spec.id}-v${version}`, submissionId: spec.id, version, createdAt: at, trigger: 'initial', triggerDetail: 'New submission', guideVersion: GUIDE.version,
    status: 'complete', documentIds: spec.documents.map((d) => d.id),
    businessClass: { value: 'printing', label: spec.industry, probability: 0.97, alternatives: [], model: '@cf/cloudflare/clef-flash' },
    facts, locations: spec.locations, losses: spec.losses,
    totals: {
      scheduleTiv: tiv, scheduleStatedTiv: tiv, declaredTiv, tiv, building: total('building'), contents: total('contents'), businessIncome: total('businessIncome'),
      locationCount: spec.locations.length, largestLocation: largest ? { id: largest.id, name: largest.name ?? largest.id, total: largest.computedTotal } : null,
      states: [...new Set(spec.locations.map((l) => l.state ?? ''))], tivSource: spec.locations.map((l) => l.sources.statedTotal!),
    },
    issues, rules: findings(spec.rules), briefing: null,
    recommendation: {
      action: spec.action, summary: spec.summary,
      rationale: spec.rationale.map((r, i) => ({ id: `r${i + 1}`, text: r.text, cites: r.cites, verification: r.weak ? 'weak' : 'supported', supportProbability: r.weak ? 0.54 : 0.95 })),
      requiredAuthority: spec.requiredAuthority ?? 'underwriter', policyAction: spec.action, modelAction: spec.modelAction === undefined ? spec.action : spec.modelAction,
      modelAgreed: spec.modelAction === undefined || spec.modelAction === spec.action, nextSteps: spec.nextSteps ?? [],
    },
    verification: {
      status: 'passed', statementsChecked: spec.rationale.length + 9, statementsSupported: spec.rationale.length + 9 - spec.rationale.filter((r) => r.weak).length, statementsRemoved: [], repairRounds: 0,
      checks: [{ id: 'numbers', label: 'Numbers match the evidence', status: 'pass', detail: 'Every figure in the briefing was found in the file.' }],
    },
    brokerDraft: null, duplicates: [], policyMatches: [], runId: `${spec.id}-run-${version}`,
  };
}

export function buildRun(analysis: Analysis, extra: Partial<AgentRun> = {}): AgentRun {
  return {
    id: analysis.runId, submissionId: analysis.submissionId, analysisVersion: analysis.version, trigger: analysis.trigger, triggerDetail: analysis.triggerDetail, mode: 'live', status: 'complete',
    startedAt: '2026-12-28T14:20:58.000Z', endedAt: '2026-12-28T14:21:40.000Z', durationMs: 42_000, startedBy: 'priya.raman',
    steps: [{
      id: `${analysis.runId}-extraction`, agent: 'extraction', status: 'complete', startedAt: '2026-12-28T14:21:02.000Z', endedAt: '2026-12-28T14:21:12.000Z', durationMs: 10_000,
      summary: 'Read 16 values from 3 documents.', handoff: '16 facts', evidenceCount: 16, toolCalls: [],
      modelCalls: [{ id: 'call-1', model: '@cf/cloudflare/clairic-flash', task: 'extract', purpose: 'Application values', mode: 'live', computedAt: '2026-12-28T14:21:03.000Z', latencyMs: 1_040, inputTokens: 1_261, outputTokens: 190, neurons: 11, attempts: 1, ok: true }],
    }],
    totals: { modelCalls: 14, cachedCalls: 0, toolCalls: 12, inputTokens: 13_300, outputTokens: 1_150, neurons: 128 }, ...extra,
  };
}

export function buildDetail(spec: CaseSpec, extra: Partial<SubmissionDetail> = {}): SubmissionDetail {
  const analysis = buildAnalysis(spec);
  const open = analysis.issues.filter((i) => i.status === 'open');
  const count = (kind: Issue['kind']) => open.filter((i) => i.kind === kind).length;
  const summary: SubmissionSummary = {
    id: spec.id, insured: spec.insured, industry: spec.industry, headquarters: spec.headquarters, broker: spec.broker, subject: `New submission: ${spec.insured}`, preview: 'Please find attached',
    receivedAt: '2026-12-28T14:14:00.000Z', dueAt: '2026-12-31T14:14:00.000Z', firstResponseAt: null, decidedAt: null, status: spec.status, coverageLines: ['Commercial property', 'General liability'],
    effectiveDate: spec.effectiveDate, tiv: analysis.totals.tiv, locationCount: spec.locations.length, states: analysis.totals.states, assistantId: spec.assistantId ?? 'priya.raman',
    underwriterId: spec.underwriterId ?? 'daniel.okafor', attachmentCount: spec.documents.length,
    issues: { missing: count('missing'), conflict: count('conflict'), uncertain: count('uncertain'), attention: count('attention'), blocking: open.filter((i) => i.severity === 'blocking').length, open: open.length },
    issueCodes: open.map((i) => i.code), suggestion: spec.action, requiredAuthority: spec.requiredAuthority ?? 'underwriter', decision: null, overridden: false, duplicateIds: [], origin: 'seed', touched: false,
    analysisVersion: analysis.version, guideVersion: GUIDE.version, version: 4, updatedAt: '2026-12-28T14:21:40.000Z', featured: null,
  };
  return {
    summary, messages: spec.messages ?? [], documents: spec.documents, analysis,
    analysisVersions: [{ version: analysis.version, createdAt: analysis.createdAt, trigger: 'initial', triggerDetail: 'New submission', action: spec.action, openIssues: open.length }],
    latestRun: buildRun(analysis), corrections: spec.corrections ?? [], decisions: [], tasks: [], notes: [],
    policySync: { status: 'not_synced', externalId: null, lastAttemptAt: null, attempts: 0 }, stale: { isStale: false, reason: null }, replyAvailable: false, allowedDecisions: [], ...extra,
  };
}

export function decide(detail: SubmissionDetail, type: DecisionType, by: string, at: string, reason: string, extra: Partial<Decision> = {}): Decision {
  const who = person(by);
  const analysis = detail.analysis!;
  const final = type === 'quote' || type === 'decline' || type === 'refer';
  const open = analysis.issues.filter((i) => i.status === 'open');
  return {
    id: `${detail.summary.id}-decision-${at.slice(0, 10)}-${type}`, submissionId: detail.summary.id, type, final, reason, overrideReason: null, disagreedWithSuggestion: false,
    suggestionAtDecision: analysis.recommendation?.action ?? null, acknowledgedIssueIds: open.map((i) => i.id), conditions: [],
    ruleIdsCited: analysis.rules.filter((r) => r.outcome === 'triggered').map((r) => r.ruleId), decidedBy: who.id, decidedByName: who.name, decidedByRole: who.role,
    authorityLimit: who.authorityLimit, tivAtDecision: analysis.totals.tiv, at,
    snapshot: {
      analysisVersion: analysis.version, guideVersion: analysis.guideVersion, guideHash: GUIDE.contentHash,
      documents: detail.documents.map((d) => ({ id: d.id, filename: d.filename, sha256: d.sha256, docClass: d.classification?.docClass ?? null })),
      keyFacts: analysis.facts.slice(0, 6).map((f) => ({ label: f.label, display: f.display, source: f.sources[0] ? `${f.sources[0].filename}, page ${f.sources[0].page}` : 'No source on file' })),
      openIssues: open.map((i) => ({ id: i.id, title: i.title, kind: i.kind, severity: i.severity })),
      triggeredRules: analysis.rules.filter((r) => r.outcome === 'triggered').map((r) => ({ id: r.ruleId, title: r.title, effect: r.effect })),
      recommendation: analysis.recommendation && { action: analysis.recommendation.action, summary: analysis.recommendation.summary }, hash: sha256(`${detail.summary.id}/${at}`),
    },
    ...extra,
  };
}

export function withDecisions(detail: SubmissionDetail, decisions: Decision[]): SubmissionDetail {
  const last = decisions.at(-1)!;
  const status = { quote: 'quoted', decline: 'declined', refer: 'referred', request_information: 'needs_info', return_to_assistant: 'returned' }[last.type] as SubmissionStatus;
  const summary = { ...detail.summary, status, decision: last.type, overridden: last.disagreedWithSuggestion, firstResponseAt: decisions[0]!.at, decidedAt: last.final && last.type !== 'refer' ? last.at : null };
  return { ...detail, summary, decisions };
}

// ---- Audit trail --------------------------------------------------------------------

export type EventSpec = [at: string, type: EventType, actor: string, summary: string, data?: Record<string, unknown>];

/** Hash-chained events. The actor is a person id, an agent name such as "agent:intake", or "system". */
export function auditTrail(submissionId: string, insured: string, specs: EventSpec[], options: { origin?: 'seed' | 'live'; firstSeq?: number } = {}): AuditEvent[] {
  let prevHash = sha256('genesis');
  return specs.map(([at, type, actor, summary, data], index) => {
    const human = personById(actor);
    const who: AuditEvent['actor'] = human
      ? { kind: 'human', id: human.id, name: human.name, role: human.role }
      : actor.startsWith('agent:') ? { kind: 'agent', id: actor.slice(6), name: `${actor[6]!.toUpperCase()}${actor.slice(7)} agent`, role: null } : { kind: 'system', id: 'system', name: 'Tarnfield', role: null };
    const group = type.split('.')[0]!;
    const category = ({ run: 'agent', analysis: 'agent', fact: 'evidence', issue: 'evidence', broker: 'correspondence', policy: 'integration', task: 'submission', note: 'submission', export: 'access', question: 'access', persona: 'access', workspace: 'access' }[group] ?? group) as EventCategory;
    const event = { seq: (options.firstSeq ?? 1) + index, id: `evt-${submissionId}-${index + 1}`, at, category, type, submissionId, insured, actor: who, summary, data: data ?? {}, prevHash, origin: options.origin ?? 'seed' };
    const hash = sha256(prevHash + JSON.stringify(event));
    prevHash = hash;
    return { ...event, hash };
  });
}

export const verifiedChain = (events: AuditEvent[]): ChainVerification => ({ ok: true, eventsChecked: 214, headHash: events.at(-1)?.hash ?? sha256('genesis'), brokenAtSeq: null, recordsChecked: 62, recordProblem: null, verifiedAt: GENERATED_AT });

// ---- Cases ------------------------------------------------------------------------------

/** Clean file, quoted as suggested. */
export function delmar(): { detail: SubmissionDetail; events: AuditEvent[] } {
  const id = 'SUB-10482';
  const documents = [
    document(id, 1, 'Delmar_Print_Works_Application.pdf', 'application'), document(id, 2, 'Delmar_SOV_2027.xlsx', 'schedule_of_values'),
    document(id, 3, 'Harbor_Mutual_Loss_Run.pdf', 'loss_run'), document(id, 4, 'Toledo_Water_Damage_Remediation.pdf', 'supporting'),
  ];
  const [, schedule, lossRun] = documents as [DocumentRecord, DocumentRecord, DocumentRecord];
  const base = buildDetail({
    id, insured: 'Delmar Print Works, LLC', industry: 'Commercial printing and binding', headquarters: 'Dayton, OH', status: 'ready', effectiveDate: '2027-03-01', documents,
    operations: 'Sheet-fed and web offset printing of catalogs, direct mail and packaging inserts for regional retailers. Bindery and finishing on site. No solvent-based flexographic work.',
    broker: { company: 'Halden Brokerage', contact: 'Meredith Shaw', email: 'mshaw@haldenbrokerage.example' },
    locations: [
      location(schedule, 1, 'Dayton plant', '1180 Linden Avenue, Dayton, OH 45410', 'OH', [3_400_000, 2_700_000, 1_100_000]),
      location(schedule, 2, 'Toledo plant', '402 Dorr Street, Toledo, OH 43607', 'OH', [2_900_000, 2_300_000, 900_000], { yearBuilt: 1987 }),
      location(schedule, 3, 'Akron bindery', '77 Kenmore Boulevard, Akron, OH 44314', 'OH', [2_500_000, 1_900_000, 700_000], { yearBuilt: 2004 }),
    ],
    losses: lossHistory(lossRun, [claim(lossRun, 1, 'HM-24-01877', '2024-02-11', 'Burst sprinkler main, water damage to paper stock in Toledo', 84_250)]),
    rules: {
      'AE-01': { outcome: 'triggered', explanation: 'Commercial printing is a target class.' },
      'LH-06': { outcome: 'satisfied', explanation: 'Water damage in 2024. The pipe was replaced and leak detection was installed.' },
    },
    action: 'quote_review', summary: 'Complete file inside underwriter authority. No rule stands in the way of a quote review.',
    rationale: [
      { text: 'Total insured value is $18,400,000 across three locations, below the $20,000,000 underwriter authority.', cites: ['T:tiv', 'R:PR-01'] },
      { text: 'The one claim in five years, $84,250 for water damage in Toledo, is closed and the repair is documented.', cites: ['C:claim-1', 'R:LH-06'] },
    ],
  });
  const decision = decide(base, 'quote', 'daniel.okafor', '2026-12-29T15:12:00.000Z',
    'Target class with good protection at all three plants. Values reconcile with the schedule and the Toledo water loss has been properly remediated. Proceeding to quote on standard terms.',
    { conditions: ['$25,000 water damage deductible at Toledo'] });
  const events = auditTrail(id, 'Delmar Print Works, LLC', [
    ['2026-12-28T14:14:00.000Z', 'submission.received', 'system', 'Submission received from Halden Brokerage with 4 attachments.'],
    ['2026-12-28T14:14:02.000Z', 'document.received', 'system', 'Delmar_Print_Works_Application.pdf received, 48 KB.'],
    ['2026-12-28T14:20:58.000Z', 'run.started', 'priya.raman', 'Preparation of version 1 started. First preparation, started by Priya Raman.'],
    ['2026-12-28T14:21:12.000Z', 'run.step_completed', 'agent:extraction', 'Read 16 values from 3 documents.'],
    ['2026-12-28T14:21:40.000Z', 'analysis.recorded', 'system', 'Version 1 recorded: insured value $18.4M, 0 open items. Suggestion: proceed to quote review.'],
    ['2026-12-28T14:21:40.000Z', 'run.completed', 'system', 'Preparation of version 1 finished in 42.0 s.'],
    ['2026-12-28T14:40:00.000Z', 'submission.assigned', 'priya.raman', 'Daniel Okafor assigned as underwriter.'],
    ['2026-12-29T15:12:00.000Z', 'decision.recorded', 'daniel.okafor', `Quoted by Daniel Okafor. ${decision.reason}`],
  ]);
  return { detail: withDecisions(base, [decision]), events };
}

/** Outside appetite on paper. A senior underwriter quoted it anyway and said why. */
export function kesslerOverride(): { detail: SubmissionDetail; events: AuditEvent[] } {
  const id = 'SUB-10468';
  const documents = [
    document(id, 1, 'Kessler_Application.pdf', 'application'), document(id, 2, 'Kessler_Schedule.xlsx', 'schedule_of_values'),
    document(id, 3, 'Prairie_Casualty_Loss_Run.pdf', 'loss_run'), document(id, 4, 'Operations_Supplement.pdf', 'supporting'),
  ];
  const [, schedule, lossRun, supplement] = documents as [DocumentRecord, DocumentRecord, DocumentRecord, DocumentRecord];
  const base = buildDetail({
    id, insured: 'Kessler Machine Shop, Inc.', industry: 'Metal fabrication or machining', headquarters: 'Wichita, KS', status: 'ready', effectiveDate: '2027-02-15', documents, underwriterId: 'margaret.liang',
    operations: 'CNC machining for agricultural and industrial customers.',
    broker: { company: 'Fenwick Insurance Group', contact: 'Dale Hutchins', email: 'dhutchins@fenwickgroup.example' },
    locations: [location(schedule, 1, 'Wichita shop', '3901 South Hydraulic Street, Wichita, KS 67216', 'KS', [4_100_000, 4_200_000, 1_100_000], { occupancy: 'Machine shop', roofYear: 2008 })],
    losses: lossHistory(lossRun, []),
    extraFacts: [fact('products_critical_use', 'Critical-use products', 'hazards', 'text', '35 percent of revenue from landing-gear pins and actuator housings', page(supplement, 2, 'Approximately 35 percent of revenue is landing-gear pins and actuator housings for regional aircraft manufacturers.'))],
    rules: {
      'GL-03': {
        outcome: 'triggered', explanation: 'The operations supplement says 35 percent of revenue is landing-gear pins and actuator housings for regional aircraft manufacturers.',
        evidence: [page(supplement, 2, 'Approximately 35 percent of revenue is landing-gear pins and actuator housings for regional aircraft manufacturers.')],
      },
      'CT-03': { outcome: 'triggered', explanation: 'The Wichita roof dates from 2008. Actual cash value and a 2 percent wind and hail deductible apply.', inputs: { 'Roof age': '18 years', Limit: '15 years' }, evidence: [cell(schedule, 'N5', '2008')] },
      'AE-01': { outcome: 'undetermined', explanation: 'Machining is not named as a target class. An underwriter should judge the fit.' },
    },
    action: 'consider_decline', summary: 'The insured makes aircraft components, which the guide places outside appetite.', requiredAuthority: 'underwriter', modelAction: 'consider_referral',
    rationale: [
      { text: 'The operations supplement states that 35 percent of revenue comes from landing-gear pins and actuator housings.', cites: ['F:products_critical_use', 'R:GL-03'] },
      { text: 'The application describes only agricultural and industrial customers, so the aircraft work is easy to miss.', cites: ['F:business_description'], weak: true },
    ],
    nextSteps: ['Confirm the share of aircraft work with the broker', 'Decide whether property can be offered without general liability'],
  });
  const decision = decide(base, 'quote', 'margaret.liang', '2026-12-29T20:47:00.000Z',
    'Property only. The building, contents and protection are acceptable, there are no losses in five years, and the aircraft exposure sits entirely in general liability, which we will not offer.',
    {
      disagreedWithSuggestion: true,
      overrideReason: 'GL-03 excludes aircraft components from the liability treaty. It does not address first-party property. The broker confirmed by telephone that the client will place general liability and products with a specialist aviation market.',
      conditions: ['General liability and products liability excluded', 'Written confirmation of the aviation liability placement before binding', 'Roof on actual cash value with a 2 percent wind and hail deductible (CT-03)'],
    });
  const events = auditTrail(id, 'Kessler Machine Shop, Inc.', [
    ['2026-12-28T14:14:00.000Z', 'submission.received', 'system', 'Submission received from Fenwick Insurance Group with 4 attachments.'],
    ['2026-12-28T14:21:40.000Z', 'analysis.recorded', 'system', 'Version 1 recorded: insured value $9.4M, 0 open items. Suggestion: consider decline.'],
    ['2026-12-28T15:02:00.000Z', 'decision.blocked', 'priya.raman', 'Priya Raman could not record "proceed to quote". Only an underwriter can record this decision.'],
    ['2026-12-29T16:30:00.000Z', 'note.added', 'margaret.liang', 'Margaret Liang added a note.', { noteId: 'note-1', text: 'Spoke to Dale Hutchins. Liability is going to an aviation market.' }],
    ['2026-12-29T20:47:00.000Z', 'decision.recorded', 'margaret.liang', `Quoted by Margaret Liang. ${decision.reason}`],
    ['2026-12-29T20:47:00.000Z', 'decision.override', 'margaret.liang', `Margaret Liang departed from the suggestion "consider decline". ${decision.overrideReason}`],
  ]);
  return { detail: withDecisions(base, [decision]), events };
}

/** Three things missing, nobody has decided. */
export function orrinUndecided(): { detail: SubmissionDetail; events: AuditEvent[] } {
  const id = 'SUB-10479';
  const documents = [
    document(id, 1, 'Orrin_Application.pdf', 'application'), document(id, 2, 'Orrin_Schedule_of_Values.xlsx', 'schedule_of_values'), document(id, 3, 'Lakeshore_Loss_Run_2021-2024.pdf', 'loss_run'),
  ];
  const [application, schedule, lossRun] = documents as [DocumentRecord, DocumentRecord, DocumentRecord];
  const detail = buildDetail({
    id, insured: 'Orrin Cold Storage, Inc.', industry: 'Cold storage or refrigerated warehousing', headquarters: 'Rockford, IL', status: 'needs_info', effectiveDate: '2027-04-01', documents,
    operations: 'Public refrigerated and frozen warehousing for food manufacturers.',
    broker: { company: 'Pike & Alder Insurance Services', contact: 'Jonah Pike', email: 'jonah@pikealder.example' },
    locations: [
      location(schedule, 1, 'Rockford cold store', '2250 Harrison Avenue, Rockford, IL 61104', 'IL', [5_200_000, 2_300_000, 1_100_000], { sprinklers: null, construction: 'Insulated metal panel', isoClass: 3, occupancy: 'Cold storage' }),
      location(schedule, 2, 'Green Bay cold store', '915 Packerland Drive, Green Bay, WI 54304', 'WI', [3_400_000, 1_500_000, 700_000], { construction: 'Insulated metal panel', isoClass: 3, occupancy: 'Cold storage' }),
    ],
    losses: lossHistory(lossRun, [], {
      yearsCovered: 2, gaps: [{ from: '2024-04-01', to: '2026-12-28', label: 'Apr 2024 to Dec 2026' }], latestValuation: '2024-04-15',
      periods: [period(lossRun, 'Lakeshore Mutual', 'LM-CP-22817', '2021-04-01', '2024-04-01', '2024-04-15', [])],
    }),
    extraFacts: [fact('refrigeration_protection', 'Refrigeration protection', 'hazards', 'text', null, null)],
    issues: [
      issue('loss_runs_incomplete', 'missing', 'blocking', 'Loss runs stop in April 2024', 'The loss run covers April 1, 2021 to April 1, 2024. The guide asks for five years, so April 2024 to today is missing.', { ruleIds: ['LH-01'], evidence: [page(lossRun, 1, 'Policy period 04/01/2021 to 04/01/2024')] }),
      issue('refrigeration_protection_missing', 'missing', 'blocking', 'Refrigeration protection is not documented', 'The question on ammonia detection, automatic shut-off and maintenance is blank on the application.', { ruleIds: ['PR-08'], evidence: [page(application, 2, 'Refrigerant leak detection:')] }),
      issue('sprinkler_status_missing:loc-1', 'missing', 'blocking', 'Sprinkler status missing for Rockford', 'The cell is blank. Rockford is valued at $8,600,000, above the $7,500,000 threshold.', { ruleIds: ['PR-06'], evidence: [cell(schedule, 'K5', '')] }),
    ],
    rules: {
      'AE-02': { outcome: 'triggered', explanation: 'Cold storage is acceptable when its protections are documented.' },
      'PR-05': { outcome: 'undetermined', explanation: 'The schedule lists insulated metal panels and gives no fire rating.' },
      'PR-06': { outcome: 'undetermined', explanation: 'Rockford is above the threshold and its sprinkler status is blank.', inputs: { 'Location value': '$8,600,000', Threshold: '$7,500,000' } },
      'PR-08': { outcome: 'triggered', explanation: 'No evidence of leak detection, shut-off or maintenance.' },
      'LH-01': { outcome: 'triggered', explanation: 'Loss runs cover 2.0 of the last five years.', inputs: { 'Years covered': '2.0', Required: '5' } },
    },
    action: 'request_information', summary: 'Three blocking items are missing. Ask the broker before underwriting review.',
    rationale: [{ text: 'Loss runs stop in April 2024 and refrigeration protection is not documented.', cites: ['I:loss_runs_incomplete', 'I:refrigeration_protection_missing'] }],
    nextSteps: ['Approve the drafted request to Pike & Alder', 'Prepare the file again when the reply arrives'],
  });
  const events = auditTrail(id, 'Orrin Cold Storage, Inc.', [
    ['2026-12-28T14:14:00.000Z', 'submission.received', 'system', 'Submission received from Pike & Alder Insurance Services with 3 attachments.'],
    ['2026-12-28T14:21:40.000Z', 'broker.draft_generated', 'agent:broker', 'Request to the broker drafted for 3 open items. A person has to approve it.'],
    ['2026-12-28T14:21:40.000Z', 'analysis.recorded', 'system', 'Version 1 recorded: insured value $14.2M, 3 open items. Suggestion: request information.'],
  ]);
  return { detail, events };
}

/** Seven locations, six claims, a referral, a correction, an accepted issue and a senior decision. */
export function largeReferral(locationCount = 7): { detail: SubmissionDetail; events: AuditEvent[] } {
  const id = 'SUB-10455';
  const reply = '2026-12-29T13:05:00.000Z';
  const documents = [
    document(id, 1, 'Calloway_Hospitality_Application.pdf', 'application'), document(id, 2, 'Calloway SOV rev2.xlsx', 'schedule_of_values', 'broker_reply', reply), document(id, 3, 'Tidewater_Loss_Run_2022-2024.pdf', 'loss_run'),
    document(id, 4, 'Meridian_Loss_Run_2024-2026.pdf', 'loss_run', 'broker_reply', reply), document(id, 5, 'Email from Crestline, December 28', 'broker_correspondence'), document(id, 6, 'Pool_and_Liquor_Supplement.pdf', 'supporting'),
  ];
  const [application, schedule, lossRun, secondRun, , supplement] = documents as [DocumentRecord, DocumentRecord, DocumentRecord, DocumentRecord, DocumentRecord, DocumentRecord];
  const sites: Array<[string, string, string, Values, Partial<LocationRow>]> = [
    ['Harborview Hotel', '18 East Bay Street, Charleston, SC 29401', 'SC', [9_100_000, 1_600_000, 1_700_000], { coastMiles: 4, yearBuilt: 1962, stories: 5, construction: 'Modified fire resistive', isoClass: 5 }],
    ['Riverwalk Inn', '411 West River Street, Savannah, GA 31401', 'GA', [7_200_000, 1_300_000, 1_300_000], { coastMiles: 14, stories: 4 }],
    ['Blue Ridge Lodge', '90 Biltmore Avenue, Asheville, NC 28801', 'NC', [5_100_000, 1_000_000, 1_000_000], { construction: 'Joisted masonry', isoClass: 2, sprinklers: 'partial' }],
    ['Falls Park Hotel', '230 South Main Street, Greenville, SC 29601', 'SC', [4_900_000, 1_000_000, 1_000_000], { yearBuilt: 2011 }],
    ['Gay Street Suites', '612 South Gay Street, Knoxville, TN 37902', 'TN', [3_800_000, 800_000, 800_000], { yearBuilt: 1931, sprinklers: 'full' }],
    ['Congaree Conference Center', '1101 Lincoln Street, Columbia, SC 29201', 'SC', [2_600_000, 700_000, 400_000], { occupancy: 'Event venue', sprinklers: 'none' }],
    ['Laundry and storage annex', '55 Meeting Street Road, North Charleston, SC 29405', 'SC', [900_000, 600_000, 0], { construction: 'Frame', isoClass: 1, sprinklers: null, occupancy: 'Commercial laundry', coastMiles: 7 }],
  ];
  const claims = [
    claim(lossRun, 1, 'TW-22-00318', '2022-08-19', 'Guest slipped on wet pool deck, knee surgery', 48_500, 0, { line: 'General Liability', carrier: 'Tidewater Casualty' }),
    claim(lossRun, 2, 'TW-23-00102', '2023-01-14', 'Frozen pipe, water damage to third-floor rooms', 61_200, 0, { carrier: 'Tidewater Casualty' }),
    claim(lossRun, 3, 'TW-23-00977', '2023-09-02', 'Kitchen hood fire, smoke damage', 20_300, 0, { carrier: 'Tidewater Casualty' }),
    claim(secondRun, 4, 'MR-24-41150', '2024-08-08', 'Tropical storm wind damage to roof covering and signage', 112_750, 0, { carrier: 'Meridian Specialty' }),
    claim(secondRun, 5, 'MR-25-40019', '2025-05-23', 'Guest assault in parking area, negligent security alleged', 22_400, 140_000, { line: 'General Liability', carrier: 'Meridian Specialty' }),
    claim(secondRun, 6, 'MR-26-40871', '2026-10-30', 'Elevator entrapment', 0, 0, { line: 'General Liability', carrier: 'Meridian Specialty', paid: null, reserved: null, incurred: null, status: null, verified: false }),
  ];
  const correction: FactCorrection = {
    id: 'cor-1', factId: 'annual_revenue', previousValue: 24_600_000, previousDisplay: '$24,600,000', newValue: 26_400_000, newDisplay: '$26,400,000',
    reason: 'Digits were transposed on the application. The broker confirmed the figure by email on December 29.', by: 'priya.raman', byName: 'Priya Raman', at: '2026-12-29T13:20:00.000Z',
  };
  const sprinklers: FactCorrection = {
    id: 'cor-2', factId: 'loc-3.sprinklers', previousValue: 'full', previousDisplay: 'Fully sprinklered', newValue: 'partial', newDisplay: 'Partly sprinklered',
    reason: 'The broker email says the east wing has no sprinklers.', by: 'priya.raman', byName: 'Priya Raman', at: '2026-12-29T13:22:00.000Z',
  };
  const base = buildDetail({
    prepared: { version: 4, at: '2026-12-29T14:02:40.000Z' },
    id, insured: 'Calloway Hospitality Group, LLC', industry: 'Hotels, motels or resorts', headquarters: 'Charleston, SC', status: 'ready', effectiveDate: '2027-03-15', documents, corrections: [correction, sprinklers],
    operations: 'Owns and operates five hotels, an event venue and a central laundry. Restaurants and bars at four sites. Outdoor pools at three.',
    broker: { company: 'Crestline Risk Partners', contact: 'Anita Desrosiers', email: 'adesrosiers@crestlinerisk.example' },
    locations: Array.from({ length: locationCount }, (_, i) => {
      const [name, address, state, values, extra] = sites[i % sites.length]!;
      return location(schedule, i + 1, i < sites.length ? name : `${name} ${Math.floor(i / sites.length) + 1}`, address, state, values, { occupancy: 'Hotel', ...extra });
    }),
    losses: lossHistory(lossRun, claims, {
      periods: [
        period(lossRun, 'Tidewater Casualty', 'TWC-GL-88120', '2022-03-15', '2024-03-15', '2026-11-30', claims.slice(0, 3)),
        period(secondRun, 'Meridian Specialty', 'MSP-200417', '2024-03-15', '2027-03-15', '2026-12-10', claims.slice(3)),
      ],
    }),
    extraFacts: [
      fact('liquor_receipts_percent', 'Liquor share of receipts', 'hazards', 'percent', 28, page(supplement, 1, 'Alcohol represents 28 percent of food and beverage receipts at Harborview.')),
      fact('swimming_pools', 'Swimming pools', 'hazards', 'text', 'Outdoor pools at three hotels, fenced, no diving boards', page(supplement, 2, 'Pools: Harborview, Riverwalk, Falls Park. Fenced. No diving boards.'), { status: 'uncertain', confidence: 0.58, quality: 'medium' }),
    ],
    issues: [
      issue('open_claim:claim-5', 'attention', 'material', 'Open claim with $140,000 reserved', 'Claim MR-25-40019 alleges negligent security at Harborview. It is in discovery.', { ruleIds: ['LH-05'], evidence: [claims[4]!.source] }),
      issue('sprinkler_status_missing:loc-7', 'missing', 'minor', 'Sprinkler status missing for the laundry annex', 'The cell is blank. The annex is valued at $1,500,000, below the threshold.', { ruleIds: ['PR-06'], evidence: [cell(schedule, 'K11', '')] }),
      issue('low_confidence_value:swimming_pools', 'uncertain', 'minor', 'Swimming pool details need a second look', 'The supplement is a poor scan and the value was read with 58 percent confidence.', {
        status: 'accepted', evidence: [page(supplement, 2, 'Pools: Harborview, Riverwalk, Falls Park. Fenced. No diving boards.')], resolution: { how: 'accepted', by: 'daniel.okafor', byName: 'Daniel Okafor', at: '2026-12-29T14:02:00.000Z', note: 'Checked against the original. Three pools, all fenced.' },
      }),
      issue('tiv_mismatch', 'conflict', 'blocking', 'Application and schedule disagree on total insured value', 'The first schedule left out the laundry annex.', {
        status: 'resolved', ruleIds: ['SR-02'], evidence: [page(application, 2, 'Total insured value: $46,800,000'), ...sites.map((_, i) => cell(schedule, `I${i + 5}`, ''))], resolution: { how: 'new_evidence', by: null, byName: null, at: '2026-12-29T13:09:00.000Z', note: 'The revised schedule from the broker includes the annex.' },
      }),
    ],
    rules: {
      'AE-02': { outcome: 'triggered', explanation: 'Hotels are acceptable when their protections are documented.' },
      'PR-01': { outcome: 'triggered', explanation: 'Total insured value of $46,800,000 is above the $20,000,000 limit for an underwriter.', inputs: { 'Total insured value': '$46,800,000', Limit: '$20,000,000' }, evidence: sites.map((_, i) => cell(schedule, `I${i + 5}`, '')) },
      'PR-04': { outcome: 'triggered', explanation: 'Blue Ridge Lodge is joisted masonry and valued at $7,100,000.', inputs: { 'Location value': '$7,100,000', Limit: '$5,000,000' }, evidence: [cell(schedule, 'G7', 'Joisted masonry'), cell(schedule, 'I7', '7100000')] },
      'PR-07': { outcome: 'triggered', explanation: 'Harborview was built in 1962 and Gay Street Suites in 1931. Update years for wiring, heating and plumbing are not in the file.' },
      'CT-01': { outcome: 'triggered', explanation: 'Harborview, Riverwalk and the annex are 4, 14 and 7 miles from the Atlantic coast.', inputs: { 'Nearest location': '4 miles', Limit: '25 miles' }, evidence: [cell(schedule, 'M5', '4'), cell(schedule, 'M6', '14'), cell(schedule, 'M11', '7')] },
      'GL-02': { outcome: 'triggered', explanation: 'Alcohol is 28 percent of receipts at Harborview.', inputs: { 'Share of receipts': '28%', Limit: '25%' }, evidence: [page(supplement, 1, 'Alcohol represents 28 percent of food and beverage receipts at Harborview.')] },
      'LH-03': { outcome: 'triggered', explanation: 'Six claims in five years.', inputs: { Claims: '6', Limit: '3' }, evidence: claims.map((c) => c.source) },
      'LH-04': { outcome: 'triggered', explanation: 'Incurred losses over five years are $405,150.', inputs: { Incurred: '$405,150', Limit: '$250,000' }, evidence: claims.map((c) => c.source) },
      'LH-05': { outcome: 'triggered', explanation: 'Claim MR-25-40019 is open with $140,000 reserved.', inputs: { Reserve: '$140,000', Limit: '$50,000' }, evidence: [claims[4]!.source] },
    },
    action: 'consider_referral', summary: 'Seven rules send this file to a senior underwriter. Nothing blocks a decision.', requiredAuthority: 'senior_underwriter',
    rationale: [
      { text: 'Total insured value of $46,800,000 is above underwriter authority.', cites: ['T:tiv', 'R:PR-01'] },
      { text: 'Three locations are within 25 miles of the coast, the nearest at 4 miles.', cites: ['L:loc-1', 'L:loc-2', 'L:loc-7', 'R:CT-01'] },
      { text: 'Six claims in five years include one open liability claim with $140,000 reserved.', cites: ['C:claim-5', 'R:LH-03', 'R:LH-05'] },
    ],
    nextSteps: ['Ask for the update years at Harborview and Gay Street Suites', 'Confirm the named storm deductible'],
  });
  const referral = decide(base, 'refer', 'daniel.okafor', '2026-12-29T14:30:00.000Z', 'Above my authority on value, and the coastal and loss rules are also triggered. The file is complete and the broker has answered every question.');
  const quote = decide(base, 'quote', 'margaret.liang', '2026-12-30T13:41:00.000Z',
    'Well-run group with improving loss experience apart from the 2025 assault claim. Coastal exposure is priced through the named storm deductible. I am comfortable at these values.',
    { conditions: ['2 percent named storm deductible at Harborview, Riverwalk and the annex', 'Liquor liability written separately', 'Update years for wiring, heating and plumbing within 30 days'] });
  const events = auditTrail(id, 'Calloway Hospitality Group, LLC', [
    ['2026-12-28T14:14:00.000Z', 'submission.received', 'system', 'Submission received from Crestline Risk Partners with 4 attachments.'],
    ['2026-12-28T14:21:40.000Z', 'analysis.recorded', 'system', 'Version 1 recorded: insured value $45.3M, 4 open items. Suggestion: request information.'],
    ['2026-12-28T15:10:00.000Z', 'broker.request_approved', 'priya.raman', 'Priya Raman approved a request to Crestline Risk Partners. It is recorded as sent.'],
    [reply, 'broker.reply_received', 'system', 'Crestline Risk Partners replied with 2 attachments.'],
    ['2026-12-29T13:09:00.000Z', 'analysis.recorded', 'system', 'Version 2 recorded: insured value $46.8M, 3 open items. Suggestion: consider referral.'],
    [correction.at, 'fact.corrected', 'priya.raman', `Annual revenue corrected from $24,600,000 to $26,400,000. ${correction.reason}`],
    [sprinklers.at, 'fact.corrected', 'priya.raman', `Sprinklers, Blue Ridge Lodge corrected from Fully sprinklered to Partly sprinklered. ${sprinklers.reason}`],
    ['2026-12-29T14:02:00.000Z', 'issue.accepted', 'daniel.okafor', 'Daniel Okafor accepted "Swimming pool details need a second look". Checked against the original. Three pools, all fenced.'],
    ['2026-12-29T14:02:40.000Z', 'analysis.recorded', 'system', 'Version 4 recorded: insured value $46.8M, 2 open items. Suggestion: consider referral.'],
    [referral.at, 'decision.recorded', 'daniel.okafor', `Referred by Daniel Okafor. ${referral.reason}`],
    [quote.at, 'decision.recorded', 'margaret.liang', `Quoted by Margaret Liang. ${quote.reason}`],
    ['2026-12-30T13:44:00.000Z', 'policy.sync_failed', 'margaret.liang', 'The policy system is unavailable (503). Trying again.'],
    ['2026-12-30T13:44:01.000Z', 'policy.sync_succeeded', 'margaret.liang', 'Record PAS-7410001 created.'],
  ], { origin: 'live', firstSeq: 187 });
  return { detail: withDecisions(base, [referral, quote]), events };
}

const SENTENCE = 'The insured has provided supplementary correspondence describing the maintenance programme, the contractor responsible and the dates on which each inspection was completed. ';

/** Every free-text field far longer than anyone should write, with an unbroken token, characters outside WinAnsi and one location worth billions. */
export function wordy(): { detail: SubmissionDetail; events: AuditEvent[] } {
  const { detail, events } = largeReferral();
  const analysis = detail.analysis!;
  const long = (n: number) => SENTENCE.repeat(n).trim();
  const unbroken = `Calloway_${'Schedule-of-Values_'.repeat(12)}final_v7.xlsx`;
  const documents = detail.documents.map((d, i) => (i === 1 ? { ...d, filename: unbroken } : d));
  const decisions = detail.decisions.map((d) => ({
    ...d, reason: `${long(16)}\n\nSecond paragraph \u2192 values \u2265 $20M \u2014 \u201cquoted text\u201d \u4f60\u597d \u{1F600}.`.slice(0, 3000), overrideReason: long(15), disagreedWithSuggestion: true,
    conditions: Array.from({ length: 10 }, (_, i) => `${i + 1}: ${long(2)}`.slice(0, 300)),
  }));
  return {
    detail: {
      ...detail, documents, decisions,
      summary: { ...detail.summary, insured: 'The Calloway Hospitality Group and Affiliated Southeastern Hotel, Conference and Restaurant Holdings, LLC doing business as Calloway' },
      analysis: {
        ...analysis,
        facts: analysis.facts.map((f) => (f.key === 'business_description' ? { ...f, value: long(7), display: long(7), sources: [{ ...f.sources[0]!, quote: long(7) }] } : f)),
        locations: analysis.locations.map((l, i) => (i === 2 ? { ...l, name: `Blue Ridge Lodge ${long(1)}`, construction: long(1), building: 98_765_432_109, contents: 98_765_432_109, computedTotal: 197_531_864_218 } : l)),
        losses: { ...analysis.losses, claims: analysis.losses.claims.map((c, i) => (i === 1 ? { ...c, claimNumber: 'TW-23-00102-CONSOLIDATED-0000000000000000001', description: long(4) } : c)) },
        issues: analysis.issues.map((i, n) => (n === 0 ? { ...i, title: long(1), detail: long(30) } : i)),
        recommendation: { ...analysis.recommendation!, summary: long(3), rationale: analysis.recommendation!.rationale.map((r) => ({ ...r, text: long(3) })) },
      },
    },
    events: events.map((e, i) => (i % 2 === 0 ? { ...e, summary: long(4) } : e)),
  };
}
