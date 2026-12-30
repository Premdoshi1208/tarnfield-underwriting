/**
 * Stand-in for the carrier's policy administration system (PAS).
 *
 * Real ones are decades old, so this one is awkward on purpose: terse field
 * names, US dates, code tables, slow answers and the occasional outage. It has
 * its own database and shares nothing with the workspace except HTTP.
 *
 *   GET  /pas/v1/health
 *   GET  /pas/v1/clients?name=     every word must appear in the insured name
 *   GET  /pas/v1/records
 *   POST /pas/v1/submissions       adds a record, or updates the one with the same EXT_REF_NO
 *
 * `PolicyAdministration` holds the behavior and works with any `SqlStore`.
 * `PolicySystem` is the Durable Object around it. Loading existing records and
 * injecting failures are RPC methods, because they belong to the demonstration
 * and not to the system being simulated.
 */
import { DurableObject } from 'cloudflare:workers';
import type { DemoState } from '../../shared/api';
import type { PolicyRecord } from '../../shared/domain';
import { formatDate, parseDate } from '../../shared/format';
import type { Env } from '../env';
import { canonicalJson } from './canonical';
import { durableSqlStore } from './sql';
import type { SqlRow, SqlStore } from './sql';

// ---------------------------------------------------------------------------
// Wire format
// ---------------------------------------------------------------------------

export type PasDecisionCode = 'QTE' | 'DCL' | 'REF' | 'PND';
export type PasEntityCode = 'LLC' | 'CORP' | 'PRTN' | 'SOLE' | 'NPRF' | 'OTHR';
export type PasLineCode = 'CPROP' | 'CGL' | 'CUMB' | 'CAUTO' | 'WCOMP' | 'EQBD' | 'INMR' | 'CYBR' | 'LIQR' | 'OTHR';
export type PasRecordType = 'CLNT' | 'PLCY' | 'SUBM';

/** Body of POST /submissions. Fields the sender does not know are left out, never blanked or guessed. */
export type PasSubmission = {
  SRC_SYS_CD: 'TRNF';
  EXT_REF_NO: string;
  INSD_NM: string;
  INSD_ADDR_TX?: string;
  ENTY_TYP_CD?: PasEntityCode;
  NAICS_CD?: string;
  PRDCR_NM: string;
  PRDCR_EMAIL_TX?: string;
  LOB_CD: PasLineCode[];
  /** MM/DD/YYYY, like every date here. */
  EFF_DT?: string;
  EXP_DT?: string;
  /** Whole dollars, like every amount here. */
  TIV_AMT?: number;
  LOC_CNT?: number;
  GL_OCC_AMT?: number;
  GL_AGG_AMT?: number;
  LOSS_CNT?: number;
  LOSS_INCD_AMT?: number;
  UW_DCSN_CD: PasDecisionCode;
  UW_DCSN_DT?: string;
  UW_NM?: string;
  GUIDE_VER_TX?: string;
  RMRK_TX?: string;
};

/** One row of GET /records and GET /clients. */
export type PasRecord = {
  REC_ID: string;
  REC_TYP_CD: PasRecordType;
  INSD_NM: string;
  INSD_ADDR_TX: string;
  REC_STS_TX: string;
  /** Line descriptions separated by semicolons. */
  LOB_TX: string;
  EFF_DT: string | null;
  EXP_DT: string | null;
  PREM_AMT: number | null;
  RMRK_TX: string;
  /** "PAS" for the existing book, "TRNF" for records sent by Tarnfield. */
  SRC_SYS_CD: 'PAS' | 'TRNF';
  EXT_REF_NO: string | null;
  REC_VER_NO: number;
  LAST_UPD_USR_ID: string | null;
  CRTD_TS: string;
};

export interface PasFieldError {
  FLD_NM: string;
  ERR_CD: string;
  ERR_TX: string;
}

const PAS_BASE_PATH = '/pas/v1';

const RETURN_CODE = {
  ok: '0000',
  badRequest: '4000',
  notFound: '4040',
  methodNotAllowed: '4050',
  keyReused: '4090',
  invalidFields: '4220',
  unavailable: '9030',
} as const;

// ---------------------------------------------------------------------------
// Code tables and record layout
// ---------------------------------------------------------------------------

const LINES: Record<PasLineCode, string> = {
  CPROP: 'Commercial property',
  CGL: 'General liability',
  CUMB: 'Commercial umbrella',
  CAUTO: 'Commercial auto',
  WCOMP: 'Workers compensation',
  EQBD: 'Equipment breakdown',
  INMR: 'Inland marine',
  CYBR: 'Cyber',
  LIQR: 'Liquor liability',
  OTHR: 'Other',
};

const DECISION_STATUS: Record<PasDecisionCode, string> = {
  QTE: 'Quote in progress',
  DCL: 'Declined',
  REF: 'Referred',
  PND: 'Submission logged',
};

const ENTITIES: readonly PasEntityCode[] = ['LLC', 'CORP', 'PRTN', 'SOLE', 'NPRF', 'OTHR'];

const RECORD_TYPE: Record<PolicyRecord['kind'], PasRecordType> = { client: 'CLNT', policy: 'PLCY', submission: 'SUBM' };

type FieldRule =
  | { type: 'text'; max: number; format?: RegExp; formatText?: string }
  | { type: 'code'; codes: readonly string[] }
  | { type: 'codes'; codes: readonly string[] }
  | { type: 'date' }
  | { type: 'integer'; min: number; max: number };

const MAX_AMOUNT = 9_999_999_999;

const SUBMISSION_LAYOUT: Record<keyof PasSubmission, FieldRule & { required?: true }> = {
  SRC_SYS_CD: { required: true, type: 'code', codes: ['TRNF'] },
  EXT_REF_NO: { required: true, type: 'text', max: 40 },
  INSD_NM: { required: true, type: 'text', max: 100 },
  INSD_ADDR_TX: { type: 'text', max: 160 },
  ENTY_TYP_CD: { type: 'code', codes: ENTITIES },
  NAICS_CD: { type: 'text', max: 6, format: /^\d{6}$/, formatText: 'MUST BE 6 DIGITS' },
  PRDCR_NM: { required: true, type: 'text', max: 100 },
  PRDCR_EMAIL_TX: { type: 'text', max: 120 },
  LOB_CD: { required: true, type: 'codes', codes: Object.keys(LINES) },
  EFF_DT: { required: true, type: 'date' },
  EXP_DT: { type: 'date' },
  TIV_AMT: { required: true, type: 'integer', min: 1, max: MAX_AMOUNT },
  LOC_CNT: { required: true, type: 'integer', min: 1, max: 999 },
  GL_OCC_AMT: { type: 'integer', min: 0, max: MAX_AMOUNT },
  GL_AGG_AMT: { type: 'integer', min: 0, max: MAX_AMOUNT },
  LOSS_CNT: { type: 'integer', min: 0, max: 999 },
  LOSS_INCD_AMT: { type: 'integer', min: 0, max: MAX_AMOUNT },
  UW_DCSN_CD: { required: true, type: 'code', codes: Object.keys(DECISION_STATUS) },
  UW_DCSN_DT: { type: 'date' },
  UW_NM: { type: 'text', max: 60 },
  GUIDE_VER_TX: { type: 'text', max: 10 },
  RMRK_TX: { type: 'text', max: 250 },
};

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const isBlank = (value: unknown) =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0);

/** Strict MM/DD/YYYY. Returns the ISO date, or null when the text is anything else. */
function legacyDate(value: unknown): string | null {
  return typeof value === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(value) ? parseDate(value) : null;
}

function checkField(value: unknown, rule: FieldRule): { code: string; text: string } | null {
  switch (rule.type) {
    case 'text':
      if (typeof value !== 'string') return { code: 'E102', text: 'MUST BE TEXT' };
      if (value.length > rule.max) return { code: 'E103', text: `LONGER THAN ${rule.max} CHARACTERS` };
      if (rule.format && !rule.format.test(value)) return { code: 'E106', text: rule.formatText ?? 'BAD FORMAT' };
      return null;
    case 'date':
      return legacyDate(value) ? null : { code: 'E104', text: 'MUST BE A VALID DATE AS MM/DD/YYYY' };
    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value)) return { code: 'E102', text: 'MUST BE A WHOLE NUMBER' };
      return value < rule.min || value > rule.max ? { code: 'E106', text: `MUST BE FROM ${rule.min} TO ${rule.max}` } : null;
    case 'code':
      return typeof value === 'string' && rule.codes.includes(value) ? null : { code: 'E105', text: `NOT IN CODE TABLE ${rule.codes.join(' ')}` };
    case 'codes': {
      const known = Array.isArray(value) && value.every((v) => typeof v === 'string' && rule.codes.includes(v));
      return known ? null : { code: 'E105', text: `MUST BE A LIST FROM CODE TABLE ${rule.codes.join(' ')}` };
    }
  }
}

/** Checks every field and reports every problem, so that the sender can fix them in one pass. */
export function validateSubmission(body: Record<string, unknown>): PasFieldError[] {
  const errors: PasFieldError[] = [];
  for (const [name, rule] of Object.entries(SUBMISSION_LAYOUT)) {
    const value = body[name];
    if (isBlank(value)) {
      if (rule.required) errors.push({ FLD_NM: name, ERR_CD: 'E101', ERR_TX: 'REQUIRED FIELD MISSING' });
      continue;
    }
    const problem = checkField(value, rule);
    if (problem) errors.push({ FLD_NM: name, ERR_CD: problem.code, ERR_TX: problem.text });
  }
  for (const name of Object.keys(body)) {
    if (!(name in SUBMISSION_LAYOUT)) errors.push({ FLD_NM: name, ERR_CD: 'E107', ERR_TX: 'FIELD NOT IN RECORD LAYOUT' });
  }
  const effective = legacyDate(body.EFF_DT);
  const expiration = legacyDate(body.EXP_DT);
  if (effective && expiration && expiration <= effective) {
    errors.push({ FLD_NM: 'EXP_DT', ERR_CD: 'E108', ERR_TX: 'MUST BE AFTER EFF_DT' });
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS PAS_RECORD (
    REC_ID TEXT PRIMARY KEY, REC_TYP_CD TEXT NOT NULL, INSD_NM TEXT NOT NULL, INSD_SRCH_NM TEXT NOT NULL, INSD_ADDR_TX TEXT NOT NULL,
    REC_STS_TX TEXT NOT NULL, LOB_TX TEXT NOT NULL, EFF_DT TEXT, EXP_DT TEXT, PREM_AMT INTEGER, RMRK_TX TEXT NOT NULL,
    SRC_SYS_CD TEXT NOT NULL, EXT_REF_NO TEXT, REC_VER_NO INTEGER NOT NULL, LAST_UPD_USR_ID TEXT, CRTD_TS TEXT NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS PAS_TXN (
    IDEM_KEY TEXT PRIMARY KEY, REC_ID TEXT NOT NULL, REC_VER_NO INTEGER NOT NULL, RQST_TX TEXT NOT NULL, RSPN_STS_NO INTEGER NOT NULL, RSPN_TX TEXT NOT NULL, TXN_TS TEXT NOT NULL
  ) WITHOUT ROWID`,
  'CREATE TABLE IF NOT EXISTS PAS_CTL (CTL_CD TEXT PRIMARY KEY, CTL_TX TEXT NOT NULL) WITHOUT ROWID',
];

const RECORD_COLUMNS =
  'REC_ID, REC_TYP_CD, INSD_NM, INSD_ADDR_TX, REC_STS_TX, LOB_TX, EFF_DT, EXP_DT, PREM_AMT, RMRK_TX, SRC_SYS_CD, EXT_REF_NO, REC_VER_NO, LAST_UPD_USR_ID, CRTD_TS';

/** A request that was carried out, kept so that the same key is never carried out twice. */
type Transaction = { IDEM_KEY: string; REC_ID: string; REC_VER_NO: number; RQST_TX: string; RSPN_STS_NO: number; RSPN_TX: string; TXN_TS: string };

/** Response to a submission that was recorded. */
type SubmissionReceipt = { RTN_CD: string; RTN_MSG: string; PAS_REC_ID: string; REC_VER_NO: number; REC_STS_TX: string; EXT_REF_NO: string; TXN_TS: string };

/** Upper case, letters and digits only, single spaces. */
const searchName = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

// ---------------------------------------------------------------------------
// The system
// ---------------------------------------------------------------------------

export type FailureMode = DemoState['policyOutage'];

export interface PolicyAdministrationOptions {
  now?: () => Date;
  /** Between 0 and 1. Sets where each response falls inside the latency range. */
  random?: () => number;
  wait?: (ms: number) => Promise<void>;
}

const LATENCY_MS = { min: 150, max: 450 };
const FIRST_RECORD_NUMBER = 7_410_001;
const MAX_BODY_CHARACTERS = 32_000;
const MAX_SEARCH_RESULTS = 50;

export class PolicyAdministration {
  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly wait: (ms: number) => Promise<void>;

  constructor(private readonly sql: SqlStore, options: PolicyAdministrationOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.random = options.random ?? Math.random;
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.createTables();
  }

  /** Loads the carrier's existing book. Safe to call on every start: only the first call writes. Returns the number of records added. */
  initialize(records: PolicyRecord[]): number {
    return this.sql.transaction(() => {
      this.createTables();
      if (this.control('LOADED_TS')) return 0;
      for (const record of records) this.importRecord(record);
      this.setControl('LOADED_TS', this.now().toISOString());
      return records.length;
    });
  }

  /** Empties the system and loads the existing book again. */
  reset(records: PolicyRecord[]): number {
    return this.sql.transaction(() => {
      for (const table of ['PAS_RECORD', 'PAS_TXN', 'PAS_CTL']) this.sql.run(`DROP TABLE IF EXISTS ${table}`);
      return this.initialize(records);
    });
  }

  failureMode(): FailureMode {
    const mode = this.control('FAIL_MODE_CD');
    return mode === 'next_request' || mode === 'all' ? mode : 'none';
  }

  setFailureMode(mode: FailureMode): void {
    this.setControl('FAIL_MODE_CD', mode);
  }

  async handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const body = request.method === 'POST' ? await request.text() : '';
    await this.wait(LATENCY_MS.min + Math.floor(this.random() * (LATENCY_MS.max - LATENCY_MS.min + 1)));

    if (!url.pathname.startsWith(`${PAS_BASE_PATH}/`)) return notFound();
    const path = url.pathname.slice(PAS_BASE_PATH.length);
    const isWrite = request.method === 'POST' && path === '/submissions';
    if (this.failsNow(isWrite)) {
      return reply(503, { RTN_CD: RETURN_CODE.unavailable, RTN_MSG: 'SYSTEM UNAVAILABLE' });
    }
    switch (path) {
      case '/health':
        return request.method === 'GET' ? this.health() : methodNotAllowed('GET');
      case '/clients':
        return request.method === 'GET' ? this.findClients(url.searchParams.get('name') ?? '') : methodNotAllowed('GET');
      case '/records':
        return request.method === 'GET' ? this.listRecords() : methodNotAllowed('GET');
      case '/submissions':
        return isWrite ? this.receive(request.headers, body) : methodNotAllowed('POST');
      default:
        return notFound();
    }
  }

  /** "next_request" waits for a submission. A background health check must not use up the failure before anyone sees it. */
  private failsNow(isWrite: boolean): boolean {
    const mode = this.failureMode();
    if (mode === 'next_request' && isWrite) this.setFailureMode('none');
    return mode === 'all' || (mode === 'next_request' && isWrite);
  }

  private health(): Response {
    const [row] = this.sql.query('SELECT COUNT(*) AS REC_CNT FROM PAS_RECORD');
    return reply(200, { RTN_CD: RETURN_CODE.ok, SYS_NM: 'PAS', SYS_STS_CD: 'UP', REC_CNT: row?.REC_CNT ?? 0, SYS_TS: this.now().toISOString() });
  }

  private findClients(name: string): Response {
    const words = searchName(name).split(' ').filter(Boolean).slice(0, 8);
    if (words.join('').length < 2) return badRequest('NAME PARAMETER NEEDS AT LEAST 2 CHARACTERS');
    const condition = words.map(() => 'instr(INSD_SRCH_NM, ?) > 0').join(' AND ');
    return recordList(this.sql.query(`SELECT ${RECORD_COLUMNS} FROM PAS_RECORD WHERE ${condition} ORDER BY INSD_NM, REC_ID LIMIT ${MAX_SEARCH_RESULTS}`, ...words));
  }

  private listRecords(): Response {
    return recordList(this.sql.query(`SELECT ${RECORD_COLUMNS} FROM PAS_RECORD ORDER BY CRTD_TS DESC, REC_ID DESC`));
  }

  private receive(headers: Headers, text: string): Response {
    const key = headers.get('idempotency-key')?.trim();
    if (!key || key.length > 200) return badRequest('IDEMPOTENCY-KEY HEADER REQUIRED, 200 CHARACTERS AT MOST');
    const body = parseObject(text);
    if (!body) return badRequest('BODY MUST BE A JSON OBJECT OF AT MOST 32000 CHARACTERS');

    const content = canonicalJson(body);
    const [earlier] = this.sql.query<Transaction>('SELECT * FROM PAS_TXN WHERE IDEM_KEY = ?', key);
    if (earlier) {
      if (earlier.RQST_TX !== content) return reply(409, { RTN_CD: RETURN_CODE.keyReused, RTN_MSG: 'KEY ALREADY USED WITH DIFFERENT DATA', PAS_REC_ID: earlier.REC_ID });
      const replay: Record<string, string> = { 'idempotent-replayed': 'true' };
      // Without this the sender would take the old response as proof that the record holds this data.
      const [latest] = this.sql.query<Transaction>('SELECT * FROM PAS_TXN WHERE REC_ID = ? ORDER BY REC_VER_NO DESC LIMIT 1', earlier.REC_ID);
      if (latest && latest.RQST_TX !== content) replay['superseded-by-version'] = String(latest.REC_VER_NO);
      return reply(earlier.RSPN_STS_NO, JSON.parse(earlier.RSPN_TX) as Record<string, unknown>, replay);
    }

    const errors = validateSubmission(body);
    if (errors.length > 0) return reply(422, { RTN_CD: RETURN_CODE.invalidFields, RTN_MSG: 'VALIDATION FAILED', ERR_CNT: errors.length, ERR_LIST: errors });

    const at = this.now().toISOString();
    return this.sql.transaction(() => {
      const { status, response } = this.saveSubmission(body as PasSubmission, headers.get('x-operator-id'), at);
      this.sql.run(
        'INSERT INTO PAS_TXN (IDEM_KEY, REC_ID, REC_VER_NO, RQST_TX, RSPN_STS_NO, RSPN_TX, TXN_TS) VALUES (?, ?, ?, ?, ?, ?, ?)',
        key, response.PAS_REC_ID, response.REC_VER_NO, content, status, JSON.stringify(response), at,
      );
      return reply(status, response);
    });
  }

  /** One record per EXT_REF_NO. A later message about the same submission updates it instead of adding a second one. */
  private saveSubmission(body: PasSubmission, operator: string | null, at: string): { status: number; response: SubmissionReceipt } {
    const [existing] = this.sql.query<{ REC_ID: string; REC_VER_NO: number }>("SELECT REC_ID, REC_VER_NO FROM PAS_RECORD WHERE SRC_SYS_CD = 'TRNF' AND EXT_REF_NO = ?", body.EXT_REF_NO);
    const recordId = existing?.REC_ID ?? this.nextRecordId();
    const version = (existing?.REC_VER_NO ?? 0) + 1;
    const statusText = DECISION_STATUS[body.UW_DCSN_CD];
    const values = [
      body.INSD_NM, searchName(body.INSD_NM), body.INSD_ADDR_TX ?? '', statusText, body.LOB_CD.map((code) => LINES[code]).join('; '),
      body.EFF_DT ?? null, body.EXP_DT ?? null, body.RMRK_TX ?? '', version, operator,
    ];
    if (existing) {
      this.sql.run(
        `UPDATE PAS_RECORD SET INSD_NM = ?, INSD_SRCH_NM = ?, INSD_ADDR_TX = ?, REC_STS_TX = ?, LOB_TX = ?, EFF_DT = ?, EXP_DT = ?, RMRK_TX = ?, REC_VER_NO = ?, LAST_UPD_USR_ID = ?
         WHERE REC_ID = ?`,
        ...values, recordId,
      );
    } else {
      this.sql.run(
        `INSERT INTO PAS_RECORD (INSD_NM, INSD_SRCH_NM, INSD_ADDR_TX, REC_STS_TX, LOB_TX, EFF_DT, EXP_DT, RMRK_TX, REC_VER_NO, LAST_UPD_USR_ID, REC_ID, REC_TYP_CD, SRC_SYS_CD, EXT_REF_NO, CRTD_TS)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBM', 'TRNF', ?, ?)`,
        ...values, recordId, body.EXT_REF_NO, at,
      );
    }
    return {
      status: existing ? 200 : 201,
      response: {
        RTN_CD: RETURN_CODE.ok, RTN_MSG: existing ? 'RECORD UPDATED' : 'RECORD ADDED', PAS_REC_ID: recordId, REC_VER_NO: version,
        REC_STS_TX: statusText, EXT_REF_NO: body.EXT_REF_NO, TXN_TS: at,
      },
    };
  }

  private nextRecordId(): string {
    const [row] = this.sql.query<{ LAST_ID: string | null }>("SELECT MAX(REC_ID) AS LAST_ID FROM PAS_RECORD WHERE REC_ID GLOB 'PAS-7[0-9][0-9][0-9][0-9][0-9][0-9]'");
    const last = Number(row?.LAST_ID?.slice(4) ?? 0);
    return `PAS-${Math.max(last + 1, FIRST_RECORD_NUMBER)}`;
  }

  private importRecord(record: PolicyRecord): void {
    this.sql.run(
      `INSERT INTO PAS_RECORD (${RECORD_COLUMNS}, INSD_SRCH_NM) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
      record.recordId, RECORD_TYPE[record.kind], record.insured, record.address, record.status, record.lines.join('; '),
      record.effectiveDate && formatDate(record.effectiveDate, 'numeric'), record.expirationDate && formatDate(record.expirationDate, 'numeric'),
      record.premium, record.notes, record.source === 'tarnfield' ? 'TRNF' : 'PAS', record.submissionId, record.createdAt, searchName(record.insured),
    );
  }

  private createTables(): void {
    for (const statement of SCHEMA) this.sql.run(statement);
  }

  private control(code: string): string | null {
    const [row] = this.sql.query<{ CTL_TX: string }>('SELECT CTL_TX FROM PAS_CTL WHERE CTL_CD = ?', code);
    return row?.CTL_TX ?? null;
  }

  private setControl(code: string, value: string): void {
    this.sql.run('INSERT INTO PAS_CTL (CTL_CD, CTL_TX) VALUES (?, ?) ON CONFLICT (CTL_CD) DO UPDATE SET CTL_TX = excluded.CTL_TX', code, value);
  }
}

function parseObject(text: string): Record<string, unknown> | null {
  if (text.length > MAX_BODY_CHARACTERS) return null;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function reply(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

const recordList = (rows: SqlRow[]) => reply(200, { RTN_CD: RETURN_CODE.ok, REC_CNT: rows.length, REC_LIST: rows });
const badRequest = (message: string) => reply(400, { RTN_CD: RETURN_CODE.badRequest, RTN_MSG: message });
const notFound = () => reply(404, { RTN_CD: RETURN_CODE.notFound, RTN_MSG: 'NO SUCH TRANSACTION' });
const methodNotAllowed = (allowed: string) => reply(405, { RTN_CD: RETURN_CODE.methodNotAllowed, RTN_MSG: 'METHOD NOT ALLOWED' }, { allow: allowed });

// ---------------------------------------------------------------------------
// Durable Object
// ---------------------------------------------------------------------------

/** One instance per workspace. Reachable only through the binding, never from the internet. */
export class PolicySystem extends DurableObject<Env> {
  private readonly administration: PolicyAdministration;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.administration = new PolicyAdministration(durableSqlStore(ctx.storage));
  }

  override fetch(request: Request): Promise<Response> {
    return this.administration.handle(request);
  }

  initialize(records: PolicyRecord[]): number {
    return this.administration.initialize(records);
  }

  reset(records: PolicyRecord[]): number {
    return this.administration.reset(records);
  }

  failureMode(): FailureMode {
    return this.administration.failureMode();
  }

  setFailureMode(mode: FailureMode): void {
    this.administration.setFailureMode(mode);
  }

  /** Deletes everything, for when the workspace that owns this instance expires. */
  async dispose(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
