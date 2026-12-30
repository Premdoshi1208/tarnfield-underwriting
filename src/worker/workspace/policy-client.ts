/**
 * Client for the policy administration system (PAS).
 *
 * Translates between the Tarnfield model and the legacy fields, and returns a
 * record of every attempt to write, including the ones that failed. Reads
 * throw `PolicySystemError` when the system does not answer.
 *
 * How a submission becomes a PAS record (`toPasSubmission`):
 *
 *   PAS field        Tarnfield value
 *   ---------------  ------------------------------------------------------------
 *   SRC_SYS_CD       always TRNF
 *   EXT_REF_NO       submission reference
 *   INSD_NM          named insured on the documents, otherwise the inbox name
 *   INSD_ADDR_TX     mailing address
 *   ENTY_TYP_CD      entity type: LLC, CORP, PRTN, SOLE, NPRF or OTHR
 *   NAICS_CD         six-digit industry code
 *   PRDCR_NM         broker company, with PRDCR_EMAIL_TX for the contact
 *   LOB_CD           coverage lines as codes; an unknown line is OTHR and named in RMRK_TX
 *   EFF_DT, EXP_DT   requested term as MM/DD/YYYY
 *   TIV_AMT, LOC_CNT total insured value the analysis settled on, and the number of locations
 *   GL_OCC_AMT       general liability each occurrence, with GL_AGG_AMT for the aggregate
 *   LOSS_CNT         claims in the last five years, with LOSS_INCD_AMT for the total incurred
 *   UW_DCSN_CD       latest final decision: QTE, DCL or REF; PND when there is none
 *   UW_DCSN_DT       date of that decision at the office, with UW_NM for the person who made it
 *   GUIDE_VER_TX     appetite guide version behind the decision
 *   RMRK_TX          reason for the decision, cut to 250 characters
 *
 * A value we do not have is left out. The PAS then names the missing field.
 */
import type { PolicyStatusResponse } from '../../shared/api';
import type { Decision, FactKey, FactValue, PolicyMatch, PolicyRecord, PolicySyncAttempt, PolicySyncState, SubmissionDetail } from '../../shared/domain';
import { formatDate, officeDay, parseDate, plural } from '../../shared/format';
import { matchPolicyRecords, searchWords } from '../analysis';
import { hashOf } from './canonical';
import type { PasDecisionCode, PasEntityCode, PasLineCode, PasRecord, PasSubmission } from './policy-system';

export const POLICY_ENDPOINT = 'https://policy.internal/pas/v1';

/** More would not help the person who reads them. */
const MAX_MATCHES = 5;

// ---------------------------------------------------------------------------
// Tarnfield model to PAS fields
// ---------------------------------------------------------------------------

const LINE_PATTERNS: Array<[RegExp, PasLineCode]> = [
  [/liquor/i, 'LIQR'],
  [/general liability|\bc?gl\b|premises/i, 'CGL'],
  [/umbrella|excess/i, 'CUMB'],
  [/\bauto/i, 'CAUTO'],
  [/workers|\bwc\b/i, 'WCOMP'],
  [/equipment breakdown|boiler/i, 'EQBD'],
  [/inland marine/i, 'INMR'],
  [/cyber/i, 'CYBR'],
  [/property|building/i, 'CPROP'],
];

const ENTITY_PATTERNS: Array<[RegExp, PasEntityCode]> = [
  [/\bl\.?l\.?c\b|limited liability company/i, 'LLC'],
  [/partnership|\bl\.?l?\.?p\b/i, 'PRTN'],
  [/sole prop|individual/i, 'SOLE'],
  [/non-?profit|not-for-profit/i, 'NPRF'],
  [/corp|\binc\b|incorporated/i, 'CORP'],
];

const DECISION_CODE: Partial<Record<Decision['type'], PasDecisionCode>> = { quote: 'QTE', decline: 'DCL', refer: 'REF' };

const REMARK_LIMIT = 250;

/** What people call each field, for messages about a rejected request. */
const FIELD_NAME: Record<string, string> = {
  SRC_SYS_CD: 'Source system',
  EXT_REF_NO: 'Submission reference',
  INSD_NM: 'Named insured',
  INSD_ADDR_TX: 'Mailing address',
  ENTY_TYP_CD: 'Entity type',
  NAICS_CD: 'NAICS code',
  PRDCR_NM: 'Broker',
  PRDCR_EMAIL_TX: 'Broker email',
  LOB_CD: 'Coverage lines',
  EFF_DT: 'Effective date',
  EXP_DT: 'Expiration date',
  TIV_AMT: 'Total insured value',
  LOC_CNT: 'Number of locations',
  GL_OCC_AMT: 'Each occurrence limit',
  GL_AGG_AMT: 'General aggregate limit',
  LOSS_CNT: 'Claims in five years',
  LOSS_INCD_AMT: 'Incurred in five years',
  UW_DCSN_CD: 'Decision',
  UW_DCSN_DT: 'Decision date',
  UW_NM: 'Decided by',
  GUIDE_VER_TX: 'Guide version',
  RMRK_TX: 'Remarks',
} satisfies Record<keyof PasSubmission, string>;

export function toPasSubmission(detail: SubmissionDetail): PasSubmission {
  const { summary, analysis } = detail;
  const values = new Map<FactKey, FactValue>(analysis?.facts.map((fact) => [fact.key, fact.value]));
  const text = (key: FactKey) => (typeof values.get(key) === 'string' ? String(values.get(key)).trim() : '') || undefined;
  const amount = (key: FactKey) => dollars(values.get(key));
  const date = (iso: string | null | undefined) => (iso ? formatDate(iso, 'numeric') : undefined);

  const decision = latestFinalDecision(detail.decisions);
  const lines = summary.coverageLines.map((name) => ({ name, code: codeFor(name, LINE_PATTERNS) ?? ('OTHR' as const) }));
  const unknownLines = lines.filter((line) => line.code === 'OTHR').map((line) => line.name);
  const entity = text('entity_type');

  return withoutUndefined<PasSubmission>({
    SRC_SYS_CD: 'TRNF',
    EXT_REF_NO: summary.id,
    INSD_NM: text('named_insured') ?? summary.insured,
    INSD_ADDR_TX: text('mailing_address'),
    ENTY_TYP_CD: entity ? (codeFor(entity, ENTITY_PATTERNS) ?? 'OTHR') : undefined,
    NAICS_CD: /\b\d{6}\b/.exec(String(values.get('naics') ?? ''))?.[0],
    PRDCR_NM: summary.broker.company,
    PRDCR_EMAIL_TX: summary.broker.email || undefined,
    LOB_CD: [...new Set(lines.map((line) => line.code))],
    EFF_DT: date(text('effective_date') ?? summary.effectiveDate),
    EXP_DT: date(text('expiration_date')),
    TIV_AMT: dollars(analysis?.totals.tiv ?? summary.tiv),
    LOC_CNT: (analysis?.totals.locationCount ?? summary.locationCount) || undefined,
    GL_OCC_AMT: amount('gl_each_occurrence'),
    GL_AGG_AMT: amount('gl_general_aggregate'),
    LOSS_CNT: analysis?.losses.periods.length ? analysis.losses.stats.fiveYearCount : undefined,
    LOSS_INCD_AMT: analysis?.losses.periods.length ? dollars(analysis.losses.stats.fiveYearIncurred) : undefined,
    UW_DCSN_CD: (decision && DECISION_CODE[decision.type]) ?? 'PND',
    UW_DCSN_DT: decision ? date(officeDay(decision.at)) : undefined,
    UW_NM: decision?.decidedByName,
    GUIDE_VER_TX: decision?.snapshot.guideVersion ?? analysis?.guideVersion,
    RMRK_TX: remark(decision, unknownLines),
  });
}

function latestFinalDecision(decisions: Decision[]): Decision | null {
  return decisions.filter((d) => d.final).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

function codeFor<T>(text: string, patterns: Array<[RegExp, T]>): T | null {
  return patterns.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

function dollars(value: FactValue | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : undefined;
}

function remark(decision: Decision | null, unknownLines: string[]): string | undefined {
  const parts = [
    unknownLines.length > 0 ? `Other lines: ${unknownLines.join(', ')}.` : '',
    decision ? decision.reason.replace(/\s+/g, ' ').trim() : '',
  ];
  const text = parts.filter(Boolean).join(' ');
  return (text.length <= REMARK_LIMIT ? text : `${text.slice(0, REMARK_LIMIT - 3).trimEnd()}...`) || undefined;
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Key for sending this payload. It is derived from the content, so a double
 * click, a second browser tab or a retry can never create a second record.
 * When the same content has to be written a second time, because other content
 * was sent in between, `PolicyClient` adds a suffix.
 */
export const policyIdempotencyKey = (payload: PasSubmission): string => `${payload.EXT_REF_NO}-${hashOf(payload).slice(0, 24)}`;

/** Works out where a submission stands from its stored attempts, oldest first. `currentKey` is the key today's payload would use. */
export function policySyncState(attempts: PolicySyncAttempt[], currentKey: string | null): PolicySyncState {
  const last = attempts.at(-1);
  const lastSuccess = attempts.findLast((a) => a.outcome !== 'failure');
  const status = !last
    ? 'not_synced'
    : last.outcome === 'failure'
      ? 'failed'
      : currentKey && !last.idempotencyKey.startsWith(currentKey)
        ? 'out_of_date'
        : 'synced';
  return { status, externalId: lastSuccess ? recordIdOf(lastSuccess.response) : null, lastAttemptAt: last?.at ?? null, attempts: attempts.length };
}

// ---------------------------------------------------------------------------
// PAS rows to Tarnfield records
// ---------------------------------------------------------------------------

const RECORD_KIND: Record<PasRecord['REC_TYP_CD'], PolicyRecord['kind']> = { CLNT: 'client', PLCY: 'policy', SUBM: 'submission' };

function toPolicyRecord(row: PasRecord): PolicyRecord {
  return {
    recordId: row.REC_ID,
    kind: RECORD_KIND[row.REC_TYP_CD],
    insured: row.INSD_NM,
    address: row.INSD_ADDR_TX,
    status: row.REC_STS_TX,
    lines: row.LOB_TX.split('; ').filter(Boolean),
    effectiveDate: parseDate(row.EFF_DT),
    expirationDate: parseDate(row.EXP_DT),
    premium: row.PREM_AMT,
    notes: row.RMRK_TX,
    source: row.SRC_SYS_CD === 'TRNF' ? 'tarnfield' : 'existing',
    submissionId: row.EXT_REF_NO,
    createdAt: row.CRTD_TS,
  };
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

/** A Durable Object stub, or anything else that answers like one. */
export interface PolicyTransport {
  fetch(url: string, init?: RequestInit): Promise<Response>;
}

export interface PolicyClientOptions {
  timeoutMs?: number;
  /** Attempts per call. Only timeouts and 5xx responses are tried again. */
  maxAttempts?: number;
  /** Pause before the second attempt. It doubles each time after that. */
  backoffMs?: number;
  now?: () => Date;
  wait?: (ms: number) => Promise<void>;
}

/** What happened on the wire. `status` is 0 when no response arrived. */
interface Exchange {
  status: number;
  /** The system had this request already and repeated its original response. */
  replayed: boolean;
  /** On a replay, the record's version now if a later request has put other data in it. */
  supersededBy: number | null;
  body: Record<string, unknown>;
  latencyMs: number;
  at: string;
}

/** The exact request, as stored in `PolicySyncAttempt.request`. A type alias, so that it is assignable to a plain record. */
type RecordedRequest = {
  method: 'POST';
  url: string;
  headers: Record<string, string>;
  body: PasSubmission;
};

export interface PolicySyncResult {
  ok: boolean;
  /** Every attempt made by this call, oldest first. Store all of them. */
  attempts: PolicySyncAttempt[];
  /** The attempt that settled the outcome. */
  last: PolicySyncAttempt;
  state: PolicySyncState;
}

export class PolicySystemError extends Error {
  constructor(message: string, readonly httpStatus: number) {
    super(message);
    this.name = 'PolicySystemError';
  }
}

class NoResponse extends Error {}

const DEFAULTS = { timeoutMs: 3_000, maxAttempts: 3, backoffMs: 300 };

export class PolicyClient {
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly backoffMs: number;
  private readonly now: () => Date;
  private readonly wait: (ms: number) => Promise<void>;

  constructor(private readonly system: PolicyTransport, options: PolicyClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;
    this.maxAttempts = options.maxAttempts ?? DEFAULTS.maxAttempts;
    this.backoffMs = options.backoffMs ?? DEFAULTS.backoffMs;
    this.now = options.now ?? (() => new Date());
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  buildPayload(detail: SubmissionDetail): PasSubmission {
    return toPasSubmission(detail);
  }

  /** Existing records that look like the same insured, best match first. */
  async lookup(insured: string, address: string | null): Promise<PolicyMatch[]> {
    const found = await Promise.all(searchWords(insured).map((word) => this.search(word)));
    const candidates = new Map(found.flat().map((record) => [record.recordId, record]));
    return matchPolicyRecords({ insured, address }, [...candidates.values()]).slice(0, MAX_MATCHES);
  }

  /** Records whose insured name contains every word of the query. */
  search(name: string): Promise<PolicyRecord[]> {
    return this.readRecords(`/clients?name=${encodeURIComponent(name)}`);
  }

  /** Everything the system holds, newest first. */
  records(): Promise<PolicyRecord[]> {
    return this.readRecords('/records');
  }

  /** Checks the connection once, without retrying. Pass recent attempts to include them in the picture. */
  async status(recent: PolicySyncAttempt[] = []): Promise<PolicyStatusResponse['connection']> {
    const check = await this.exchange('GET', '/health', {});
    const latencies = [...(check.status > 0 ? [check.latencyMs] : []), ...recent.filter((a) => a.httpStatus > 0).map((a) => a.latencyMs)];
    const lastAttempt = recent.at(-1);
    const lastFailed = lastAttempt !== undefined && isTransient(lastAttempt.httpStatus);
    return {
      status: check.status !== 200 ? 'offline' : lastFailed ? 'degraded' : 'connected',
      endpoint: POLICY_ENDPOINT,
      lastCheckedAt: check.at,
      averageLatencyMs: latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
    };
  }

  /** Sends the submission. Failures are returned as attempt records, not thrown. `approvedBy` is the id of the person who confirmed it. */
  sync(detail: SubmissionDetail, options: { idempotencyKey: string; approvedBy: string }): Promise<PolicySyncResult> {
    const request: RecordedRequest = {
      method: 'POST',
      url: `${POLICY_ENDPOINT}/submissions`,
      headers: { 'content-type': 'application/json', 'idempotency-key': options.idempotencyKey, 'x-operator-id': options.approvedBy },
      body: this.buildPayload(detail),
    };
    return this.send(request, detail.summary, detail.policySync);
  }

  /**
   * Sends a failed request again, unchanged and with the same key. If the
   * original did get through, the system answers with the record it already made.
   */
  retry(failed: PolicySyncAttempt, state: PolicySyncState): Promise<PolicySyncResult> {
    return this.send(failed.request as RecordedRequest, { id: failed.submissionId, insured: failed.insured }, state);
  }

  private async send(request: RecordedRequest, submission: { id: string; insured: string }, before: PolicySyncState): Promise<PolicySyncResult> {
    const attempts: PolicySyncAttempt[] = [];
    let last: PolicySyncAttempt;
    for (let n = 1; ; n += 1) {
      const exchange = await this.exchange('POST', '/submissions', request.headers, request.body);
      const willRetry = isTransient(exchange.status) && n < this.maxAttempts;
      last = {
        id: `sync-${crypto.randomUUID()}`,
        submissionId: submission.id,
        insured: submission.insured,
        at: exchange.at,
        attempt: before.attempts + n,
        idempotencyKey: request.headers['idempotency-key'] ?? '',
        outcome: !isSuccess(exchange.status) ? 'failure' : exchange.replayed ? 'duplicate' : 'success',
        httpStatus: exchange.status,
        latencyMs: exchange.latencyMs,
        message: describe(exchange, willRetry, this.timeoutMs),
        request,
        response: exchange.body,
      };
      attempts.push(last);
      if (exchange.supersededBy !== null) {
        // Under the old key the system only repeats its old response and keeps the other data. This has to be a request of its own.
        const headers = { ...request.headers, 'idempotency-key': `${last.idempotencyKey}-v${exchange.supersededBy}` };
        const again = await this.send({ ...request, headers }, submission, { ...before, attempts: before.attempts + n });
        return { ...again, attempts: [...attempts, ...again.attempts] };
      }
      if (!willRetry) break;
      await this.wait(this.backoffMs * 2 ** (n - 1));
    }
    const ok = last.outcome !== 'failure';
    return {
      ok,
      attempts,
      last,
      state: {
        status: ok ? 'synced' : 'failed',
        externalId: (ok ? recordIdOf(last.response) : null) ?? before.externalId,
        lastAttemptAt: last.at,
        attempts: before.attempts + attempts.length,
      },
    };
  }

  private async readRecords(path: string): Promise<PolicyRecord[]> {
    for (let n = 1; ; n += 1) {
      const exchange = await this.exchange('GET', path, {});
      if (exchange.status === 200) return (exchange.body.REC_LIST as PasRecord[]).map(toPolicyRecord);
      if (!isTransient(exchange.status) || n >= this.maxAttempts) throw new PolicySystemError(describe(exchange, false, this.timeoutMs), exchange.status);
      await this.wait(this.backoffMs * 2 ** (n - 1));
    }
  }

  /** One request and its response. Never throws: a timeout or a broken connection comes back as status 0. */
  private async exchange(method: 'GET' | 'POST', path: string, headers: Record<string, string>, body?: PasSubmission): Promise<Exchange> {
    const started = this.now();
    const deadline = startDeadline(this.timeoutMs);
    const elapsed = () => ({ at: started.toISOString(), latencyMs: Math.max(0, this.now().getTime() - started.getTime()) });
    const call = async () => {
      const response = await this.system.fetch(`${POLICY_ENDPOINT}${path}`, { method, headers, body: body && JSON.stringify(body), signal: deadline.signal });
      return { response, text: await response.text() };
    };
    try {
      const { response, text } = await Promise.race([call(), deadline.expired]);
      const newer = response.headers.get('superseded-by-version');
      return { status: response.status, replayed: response.headers.get('idempotent-replayed') === 'true', supersededBy: newer ? Number(newer) : null, body: parseBody(text), ...elapsed() };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return { status: 0, replayed: false, supersededBy: null, body: { error: error instanceof NoResponse ? 'timeout' : 'connection_failed', detail }, ...elapsed() };
    } finally {
      deadline.cancel();
    }
  }
}

/** Settles the race even when the transport ignores the abort signal. */
function startDeadline(ms: number): { signal: AbortSignal; expired: Promise<never>; cancel: () => void } {
  const controller = new AbortController();
  let expire: (reason: Error) => void = () => undefined;
  const expired = new Promise<never>((_, reject) => { expire = reject; });
  const timer = setTimeout(() => {
    expire(new NoResponse(`No response within ${ms} ms`));
    controller.abort();
  }, ms);
  return { signal: controller.signal, expired, cancel: () => clearTimeout(timer) };
}

const isSuccess = (status: number) => status >= 200 && status < 300;
/** No response, or a server-side failure. Anything else would fail the same way again. */
const isTransient = (status: number) => status === 0 || status >= 500;

function parseBody(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // Not JSON. Keep the text so that the record still shows what came back.
  }
  return { text };
}

function recordIdOf(response: Record<string, unknown>): string | null {
  return typeof response.PAS_REC_ID === 'string' ? response.PAS_REC_ID : null;
}

function describe(exchange: Exchange, willRetry: boolean, timeoutMs: number): string {
  const { status, body } = exchange;
  const next = willRetry ? 'Trying again.' : 'Retry when the system is back.';
  if (status === 0) {
    const cause = body.error === 'timeout' ? `No response within ${timeoutMs / 1000} seconds.` : 'The connection to the policy system failed.';
    return `${cause} ${next}`;
  }
  if (isSuccess(status)) {
    const id = recordIdOf(body);
    if (exchange.supersededBy !== null) return `The policy system had this data before, but record ${id} has changed since. Sending it again as a new request.`;
    if (exchange.replayed) return `The policy system already had this request. It returned the existing record ${id} and created nothing new.`;
    return status === 201 ? `Record ${id} created.` : `Record ${id} updated.`;
  }
  if (status >= 500) return `The policy system is unavailable (${status}). ${next}`;
  if (status === 409) return 'This request reused a key that belongs to different data. The policy system changed nothing.';
  if (status === 422) {
    const errors = Array.isArray(body.ERR_LIST) ? (body.ERR_LIST as Array<{ FLD_NM: string; ERR_TX: string }>) : [];
    const problems = errors.map(({ FLD_NM: field, ERR_TX: problem }) => `${FIELD_NAME[field] ? `${FIELD_NAME[field]} (${field})` : field}: ${problem.toLowerCase()}`);
    return `The policy system rejected ${plural(errors.length, 'field')}. ${problems.join('; ')}.`;
  }
  return `The policy system rejected the request (${status}${body.RTN_MSG ? `, ${String(body.RTN_MSG).toLowerCase()}` : ''}).`;
}
