import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PolicyRecord, PolicySyncAttempt, SubmissionDetail } from '../../src/shared/domain';
import type { SqlRow, SqlStore } from '../../src/worker/workspace/sql';
import { delmar, kesslerOverride, largeReferral, orrinUndecided } from './reporting-fixtures';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(readonly ctx: unknown, readonly env: unknown) {}
  },
}));

import { POLICY_ENDPOINT, PolicyClient, PolicySystemError, policyIdempotencyKey, policySyncState, toPasSubmission } from '../../src/worker/workspace/policy-client';
import type { PolicyTransport } from '../../src/worker/workspace/policy-client';
import { PolicyAdministration, PolicySystem, validateSubmission } from '../../src/worker/workspace/policy-system';

const START = Date.parse('2026-12-30T14:00:00.000Z');

function sqliteStore(): SqlStore {
  const db = new DatabaseSync(':memory:');
  let depth = 0;
  return {
    query: <T extends SqlRow>(sql: string, ...params: unknown[]) => db.prepare(sql).all(...(params as string[])) as T[],
    run: (sql, ...params) => void db.prepare(sql).run(...params),
    transaction: (work) => {
      if (depth > 0) return work();
      depth += 1;
      db.exec('BEGIN');
      try {
        const result = work();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        depth -= 1;
      }
    },
  };
}

const existing = (recordId: string, insured: string, extra: Partial<PolicyRecord> = {}): PolicyRecord => ({
  recordId, kind: 'policy', insured, address: '1180 Linden Ave, Dayton, OH 45410', status: 'In force', lines: ['Commercial property', 'General liability'],
  effectiveDate: '2026-03-01', expirationDate: '2027-03-01', premium: 71_400, notes: 'Renews March 1.', source: 'existing', submissionId: null, createdAt: '2021-02-11T09:00:00.000Z', ...extra,
});

const BOOK = [
  existing('PAS-7300120', 'Delmar Print Works LLC'),
  existing('PAS-7300455', 'Lakefront Self-Storage, L.L.C.', { address: '88 Peach Street, Erie, PA 16501', status: 'Expired' }),
  existing('PAS-7300456', 'Lakefront Marina Holdings, Inc.', { kind: 'client', address: '2 Bayfront Parkway, Erie, PA 16507', lines: [], effectiveDate: null, expirationDate: null, premium: null, notes: '' }),
];

/** The legacy system, a client connected to it, and a clock that only moves when one of them waits. */
function connect(options: { random?: number; records?: PolicyRecord[]; transport?: (direct: PolicyTransport) => PolicyTransport; timeoutMs?: number } = {}) {
  let clock = START;
  const pauses: number[] = [];
  const latencies: number[] = [];
  const now = () => new Date(clock);
  const pas = new PolicyAdministration(sqliteStore(), { now, random: () => options.random ?? 0.5, wait: async (ms) => { latencies.push(ms); clock += ms; } });
  pas.initialize(options.records ?? BOOK);
  const direct: PolicyTransport = { fetch: (url, init) => pas.handle(new Request(url, init)) };
  const client = new PolicyClient(options.transport?.(direct) ?? direct, { now, timeoutMs: options.timeoutMs, wait: async (ms) => { pauses.push(ms); clock += ms; } });
  const post = (body: unknown, key: string | null = 'key-1') =>
    direct.fetch(`${POLICY_ENDPOINT}/submissions`, { method: 'POST', headers: key ? { 'idempotency-key': key } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const get = (path: string) => direct.fetch(`${POLICY_ENDPOINT}${path}`);
  return { pas, client, post, get, pauses, latencies };
}

const json = async (response: Response) => (await response.json()) as Record<string, unknown>;
const send = (client: PolicyClient, detail: SubmissionDetail) => client.sync(detail, { idempotencyKey: policyIdempotencyKey(client.buildPayload(detail)), approvedBy: 'daniel.okafor' });

const VALID = toPasSubmission(delmar().detail);

describe('policy administration system', () => {
  it('answers health checks after 150 to 450 ms', async () => {
    const slowest = connect({ random: 0.9999 });
    expect(await json(await slowest.get('/health'))).toMatchObject({ RTN_CD: '0000', SYS_STS_CD: 'UP', REC_CNT: 3 });
    const fastest = connect({ random: 0 });
    await fastest.get('/health');
    expect([fastest.latencies, slowest.latencies]).toEqual([[150], [450]]);
  });

  it('records a submission under its own number, after the highest one in use', async () => {
    const { post, get } = connect({ records: [existing('PAS-7999001', 'Older Account, Inc.')] });
    const response = await post(VALID);
    expect(response.status).toBe(201);
    expect(await json(response)).toEqual({
      RTN_CD: '0000', RTN_MSG: 'RECORD ADDED', PAS_REC_ID: 'PAS-7999002', REC_VER_NO: 1, REC_STS_TX: 'Quote in progress', EXT_REF_NO: 'SUB-10482', TXN_TS: '2026-12-30T14:00:00.300Z',
    });
    expect((await json(await get('/records'))).REC_CNT).toBe(2);
  });

  it('starts at PAS-7410001 when no existing number is higher', async () => {
    expect(await json(await connect().post(VALID))).toMatchObject({ PAS_REC_ID: 'PAS-7410001' });
  });

  it.each([
    ['EFF_DT', '2027-03-01', 'E104'],
    ['EFF_DT', '3/1/2027', 'E104'],
    ['EFF_DT', '02/30/2027', 'E104'],
    ['EFF_DT', undefined, 'E101'],
    ['EXP_DT', '03/01/2027', 'E108'],
    ['INSD_NM', '   ', 'E101'],
    ['INSD_NM', 'x'.repeat(101), 'E103'],
    ['TIV_AMT', '18400000', 'E102'],
    ['TIV_AMT', 18_400_000.5, 'E102'],
    ['TIV_AMT', 0, 'E106'],
    ['LOC_CNT', null, 'E101'],
    ['LOB_CD', ['CPROP', 'FIRE'], 'E105'],
    ['LOB_CD', [], 'E101'],
    ['LOB_CD', 'CPROP', 'E105'],
    ['UW_DCSN_CD', 'YES', 'E105'],
    ['NAICS_CD', '3231', 'E106'],
    ['PREM_AMT', 100, 'E107'],
  ])('rejects %s = %j with %s', (field, value, code) => {
    expect(validateSubmission({ ...VALID, [field]: value })).toEqual([{ FLD_NM: field, ERR_CD: code, ERR_TX: expect.any(String) }]);
  });

  it('reports every bad field at once, stores nothing and leaves the key free', async () => {
    const { post, get } = connect();
    const response = await post({ ...VALID, EFF_DT: 'soon', TIV_AMT: -1, PRDCR_NM: '' });
    expect(response.status).toBe(422);
    const body = await json(response);
    expect(body.ERR_CNT).toBe(3);
    expect((body.ERR_LIST as Array<{ FLD_NM: string }>).map((e) => e.FLD_NM).sort()).toEqual(['EFF_DT', 'PRDCR_NM', 'TIV_AMT']);
    expect((await json(await get('/records'))).REC_CNT).toBe(3);
    expect((await post(VALID)).status).toBe(201);
  });

  it('replays the original response for the same key and content, whatever the field order', async () => {
    const { post, get } = connect();
    const first = await post(VALID);
    const reordered = Object.fromEntries(Object.entries(VALID).toReversed());
    const second = await post(reordered);
    expect(second.status).toBe(201);
    expect(second.headers.get('idempotent-replayed')).toBe('true');
    expect(first.headers.get('idempotent-replayed')).toBeNull();
    expect(await json(second)).toEqual(await json(first));
    expect((await json(await get('/records'))).REC_CNT).toBe(4);
  });

  it('answers 409 when a key comes back with different content, and changes nothing', async () => {
    const { post, get } = connect();
    await post(VALID);
    const response = await post({ ...VALID, TIV_AMT: 21_000_000 });
    expect(response.status).toBe(409);
    expect(await json(response)).toMatchObject({ RTN_CD: '4090', PAS_REC_ID: 'PAS-7410001' });
    const { REC_LIST } = await json(await get('/clients?name=delmar'));
    expect(REC_LIST).toHaveLength(2);
    expect(REC_LIST).toContainEqual(expect.objectContaining({ REC_ID: 'PAS-7410001', REC_VER_NO: 1 }));
  });

  it('updates the same record when a submission is sent again under a new key', async () => {
    const { post } = connect();
    await post({ ...VALID, UW_DCSN_CD: 'REF' }, 'referral');
    const response = await post(VALID, 'quote');
    expect(response.status).toBe(200);
    expect(await json(response)).toMatchObject({ RTN_MSG: 'RECORD UPDATED', PAS_REC_ID: 'PAS-7410001', REC_VER_NO: 2, REC_STS_TX: 'Quote in progress' });
  });

  it('says on a replay when the record holds something else by now', async () => {
    const { post } = connect();
    const referral = { ...VALID, UW_DCSN_CD: 'REF' };
    const supersededBy = async () => (await post(referral, 'referral')).headers.get('superseded-by-version');
    await post(referral, 'referral');
    expect(await supersededBy()).toBeNull();
    await post(VALID, 'quote');
    expect(await supersededBy()).toBe('2');
    expect(await json(await post(referral, 'referral'))).toMatchObject({ RTN_MSG: 'RECORD ADDED', REC_VER_NO: 1, REC_STS_TX: 'Referred' });
    await post(referral, 'referral once more');
    expect(await supersededBy()).toBeNull();
  });

  it('fails the next submission only, and does not spend the failure on a health check', async () => {
    const { pas, post, get } = connect();
    pas.setFailureMode('next_request');
    expect((await get('/health')).status).toBe(200);
    expect((await post(VALID)).status).toBe(503);
    expect(pas.failureMode()).toBe('none');
    expect((await post(VALID)).status).toBe(201);
  });

  it('fails everything until the outage is lifted', async () => {
    const { pas, post, get } = connect();
    pas.setFailureMode('all');
    const statuses = [await get('/health'), await get('/records'), await get('/clients?name=delmar'), await post(VALID)].map((r) => r.status);
    expect(statuses).toEqual([503, 503, 503, 503]);
    pas.setFailureMode('none');
    expect((await json(await get('/records'))).REC_CNT).toBe(3);
  });

  it('loads the existing book once and reloads it on reset', async () => {
    const { pas, post, get } = connect();
    expect(pas.initialize(BOOK)).toBe(0);
    await post(VALID);
    pas.setFailureMode('all');
    expect(pas.reset(BOOK.slice(0, 1))).toBe(1);
    expect(pas.failureMode()).toBe('none');
    expect((await json(await get('/records'))).REC_CNT).toBe(1);
    expect((await post(VALID)).headers.get('idempotent-replayed')).toBeNull();
  });

  it('refuses requests it cannot make sense of', async () => {
    const { post, get } = connect();
    expect((await post(VALID, null)).status).toBe(400);
    expect((await post('{"INSD_NM":')).status).toBe(400);
    expect((await post('[]')).status).toBe(400);
    expect((await post(JSON.stringify({ ...VALID, RMRK_TX: 'x'.repeat(40_000) }))).status).toBe(400);
    expect((await get('/clients?name=')).status).toBe(400);
    expect((await get('/submissions')).status).toBe(405);
    expect((await get('/policies')).status).toBe(404);
  });

  it('runs inside a Durable Object', async () => {
    const db = new DatabaseSync(':memory:');
    const storage = {
      sql: {
        exec: (query: string, ...bindings: string[]) => {
          const rows = db.prepare(query).all(...bindings);
          return { toArray: () => rows };
        },
      },
      transactionSync: <T>(work: () => T) => work(),
    };
    const system = new PolicySystem({ storage } as never, {} as never);
    expect(system.initialize(BOOK)).toBe(3);
    system.setFailureMode('all');
    expect((await system.fetch(new Request(`${POLICY_ENDPOINT}/health`))).status).toBe(503);
    expect(system.failureMode()).toBe('all');
    expect(system.reset(BOOK)).toBe(3);
    expect(await json(await system.fetch(new Request(`${POLICY_ENDPOINT}/health`)))).toMatchObject({ REC_CNT: 3 });
  });
});

describe('mapping a submission to the legacy fields', () => {
  it('maps a quoted submission', () => {
    expect(toPasSubmission(delmar().detail)).toEqual({
      SRC_SYS_CD: 'TRNF', EXT_REF_NO: 'SUB-10482', INSD_NM: 'Delmar Print Works, LLC', INSD_ADDR_TX: '1180 Linden Avenue, Dayton, OH 45410', ENTY_TYP_CD: 'LLC', NAICS_CD: '323111',
      PRDCR_NM: 'Halden Brokerage', PRDCR_EMAIL_TX: 'mshaw@haldenbrokerage.example', LOB_CD: ['CPROP', 'CGL'], EFF_DT: '03/01/2027', EXP_DT: '03/01/2028', TIV_AMT: 18_400_000, LOC_CNT: 3,
      GL_OCC_AMT: 1_000_000, GL_AGG_AMT: 2_000_000, LOSS_CNT: 1, LOSS_INCD_AMT: 84_250, UW_DCSN_CD: 'QTE', UW_DCSN_DT: '12/29/2026', UW_NM: 'Daniel Okafor', GUIDE_VER_TX: '2026.2',
      RMRK_TX: 'Target class with good protection at all three plants. Values reconcile with the schedule and the Toledo water loss has been properly remediated. Proceeding to quote on standard terms.',
    });
  });

  it.each([delmar, kesslerOverride, largeReferral, orrinUndecided])('produces a payload the system accepts (%o)', (build) => {
    expect(validateSubmission(toPasSubmission(build().detail))).toEqual([]);
  });

  it('uses the latest final decision and marks an undecided submission as pending', () => {
    expect(toPasSubmission(largeReferral().detail)).toMatchObject({ UW_DCSN_CD: 'QTE', UW_NM: 'Margaret Liang', UW_DCSN_DT: '12/30/2026' });
    const pending = toPasSubmission(orrinUndecided().detail);
    expect(pending).toMatchObject({ UW_DCSN_CD: 'PND', GUIDE_VER_TX: '2026.2' });
    expect(pending).not.toHaveProperty('UW_NM');
    expect(pending).not.toHaveProperty('RMRK_TX');
  });

  it('leaves out what is unknown, and the system then names the missing fields', () => {
    const { detail } = delmar();
    const unread = { ...detail, analysis: null, decisions: [], summary: { ...detail.summary, tiv: null, locationCount: null, effectiveDate: null } };
    const payload = toPasSubmission(unread);
    expect(Object.keys(payload)).toEqual(['SRC_SYS_CD', 'EXT_REF_NO', 'INSD_NM', 'PRDCR_NM', 'PRDCR_EMAIL_TX', 'LOB_CD', 'UW_DCSN_CD']);
    expect(validateSubmission(payload).map((e) => `${e.FLD_NM} ${e.ERR_CD}`)).toEqual(['EFF_DT E101', 'TIV_AMT E101', 'LOC_CNT E101']);
  });

  it('names coverage lines that have no code and shortens long remarks', () => {
    const { detail } = delmar();
    const payload = toPasSubmission({
      ...detail, summary: { ...detail.summary, coverageLines: ['Property', 'GL', 'Pollution'] }, decisions: detail.decisions.map((d) => ({ ...d, reason: 'Because of this. '.repeat(40) })),
    });
    expect(payload.LOB_CD).toEqual(['CPROP', 'CGL', 'OTHR']);
    expect(payload.RMRK_TX).toMatch(/^Other lines: Pollution\. Because of this\..*\.\.\.$/);
    expect(payload.RMRK_TX!.length).toBeLessThanOrEqual(250);
  });

  it('derives the key from the content', () => {
    const key = policyIdempotencyKey(VALID);
    expect(key).toMatch(/^SUB-10482-[0-9a-f]{24}$/);
    expect(policyIdempotencyKey(Object.fromEntries(Object.entries(VALID).toReversed()) as typeof VALID)).toBe(key);
    expect(policyIdempotencyKey({ ...VALID, TIV_AMT: 1 })).not.toBe(key);
  });
});

describe('policy client', () => {
  let detail: SubmissionDetail;
  beforeEach(() => { ({ detail } = delmar()); });

  it('keeps the exact request and response of a successful attempt', async () => {
    const { client } = connect();
    const result = await send(client, detail);
    expect(result).toMatchObject({ ok: true, state: { status: 'synced', externalId: 'PAS-7410001', lastAttemptAt: '2026-12-30T14:00:00.000Z', attempts: 1 } });
    expect(result.attempts).toEqual([{
      id: expect.stringMatching(/^sync-/), submissionId: 'SUB-10482', insured: 'Delmar Print Works, LLC', at: '2026-12-30T14:00:00.000Z', attempt: 1, idempotencyKey: policyIdempotencyKey(VALID),
      outcome: 'success', httpStatus: 201, latencyMs: 300, message: 'Record PAS-7410001 created.',
      request: {
        method: 'POST', url: 'https://policy.internal/pas/v1/submissions',
        headers: { 'content-type': 'application/json', 'idempotency-key': policyIdempotencyKey(VALID), 'x-operator-id': 'daniel.okafor' }, body: VALID,
      },
      response: { RTN_CD: '0000', RTN_MSG: 'RECORD ADDED', PAS_REC_ID: 'PAS-7410001', REC_VER_NO: 1, REC_STS_TX: 'Quote in progress', EXT_REF_NO: 'SUB-10482', TXN_TS: '2026-12-30T14:00:00.300Z' },
    }]);
  });

  it('tries again after one failure and shows both attempts', async () => {
    const { pas, client, pauses } = connect();
    pas.setFailureMode('next_request');
    const { ok, attempts, last } = await send(client, detail);
    expect(ok).toBe(true);
    expect(attempts.map((a) => [a.attempt, a.outcome, a.httpStatus, a.message])).toEqual([
      [1, 'failure', 503, 'The policy system is unavailable (503). Trying again.'],
      [2, 'success', 201, 'Record PAS-7410001 created.'],
    ]);
    expect(last).toBe(attempts[1]);
    expect(pauses).toEqual([300]);
  });

  it('gives up after three attempts, then succeeds when the same request is retried', async () => {
    const { pas, client, pauses } = connect();
    pas.setFailureMode('all');
    const failed = await send(client, detail);
    expect(failed).toMatchObject({ ok: false, state: { status: 'failed', externalId: null, attempts: 3 } });
    expect(failed.attempts.map((a) => a.httpStatus)).toEqual([503, 503, 503]);
    expect(failed.last.message).toBe('The policy system is unavailable (503). Retry when the system is back.');
    expect(pauses).toEqual([300, 600]);

    pas.setFailureMode('none');
    const retried = await client.retry(failed.last, failed.state);
    expect(retried).toMatchObject({ ok: true, state: { status: 'synced', externalId: 'PAS-7410001', attempts: 4 } });
    expect(retried.last).toMatchObject({ attempt: 4, idempotencyKey: failed.last.idempotencyKey, request: failed.last.request, outcome: 'success' });
  });

  it('creates one record when the response to the first attempt is lost', async () => {
    let calls = 0;
    const { client } = connect({
      transport: (direct) => ({
        fetch: async (url, init) => {
          const response = await direct.fetch(url, init);
          calls += 1;
          if (calls === 1) throw new Error('Network connection lost.');
          return response;
        },
      }),
    });
    const { attempts, state } = await send(client, detail);
    expect(attempts.map((a) => [a.outcome, a.httpStatus])).toEqual([['failure', 0], ['duplicate', 201]]);
    expect(attempts[0]!.response).toEqual({ error: 'connection_failed', detail: 'Network connection lost.' });
    expect(attempts[1]!.message).toBe('The policy system already had this request. It returned the existing record PAS-7410001 and created nothing new.');
    expect(state).toMatchObject({ status: 'synced', externalId: 'PAS-7410001' });
    expect((await client.records()).filter((r) => r.submissionId === 'SUB-10482')).toHaveLength(1);
  });

  it('writes a value back that was changed and then restored', async () => {
    const { client } = connect();
    const starting = (date: string): SubmissionDetail => {
      const facts = detail.analysis!.facts.map((fact) => (fact.key === 'effective_date' ? { ...fact, value: date } : fact));
      return { ...detail, analysis: { ...detail.analysis!, facts } };
    };
    const stored: PolicySyncAttempt[] = [];
    let policySync = detail.policySync;
    for (const date of ['2027-03-01', '2027-04-01', '2027-03-01']) {
      const { attempts, state } = await send(client, { ...starting(date), policySync });
      stored.push(...attempts);
      policySync = state;
      expect((await client.records())[0]).toMatchObject({ recordId: 'PAS-7410001', effectiveDate: date });
    }
    const key = policyIdempotencyKey(client.buildPayload(starting('2027-03-01')));
    expect(stored.slice(2).map((a) => [a.attempt, a.idempotencyKey, a.outcome, a.message])).toEqual([
      [3, key, 'duplicate', 'The policy system had this data before, but record PAS-7410001 has changed since. Sending it again as a new request.'],
      [4, `${key}-v2`, 'success', 'Record PAS-7410001 updated.'],
    ]);
    expect(policySync).toMatchObject({ status: 'synced', attempts: 4 });
    expect(policySyncState(stored, key)).toEqual(policySync);

    const { attempts } = await send(client, { ...starting('2027-03-01'), policySync });
    expect(attempts.map((a) => [a.outcome, a.message])).toEqual([['duplicate', 'The policy system already had this request. It returned the existing record PAS-7410001 and created nothing new.']]);
  });

  it('stops waiting for a system that never answers', async () => {
    const signals: AbortSignal[] = [];
    const silent: PolicyTransport = { fetch: (_, init) => { signals.push(init!.signal as AbortSignal); return new Promise(() => undefined); } };
    const { client } = connect({ transport: () => silent, timeoutMs: 15 });
    const { ok, attempts } = await send(client, detail);
    expect(ok).toBe(false);
    expect(attempts.map((a) => a.httpStatus)).toEqual([0, 0, 0]);
    expect(attempts[2]).toMatchObject({ message: 'No response within 0.015 seconds. Retry when the system is back.', response: { error: 'timeout' } });
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it('waits three seconds for an answer', async () => {
    vi.useFakeTimers();
    try {
      const { client } = connect({ transport: () => ({ fetch: () => new Promise(() => undefined) }) });
      let answer: unknown = null;
      void client.status().then((connection) => { answer = connection; });
      await vi.advanceTimersByTimeAsync(2_999);
      expect(answer).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(answer).toMatchObject({ status: 'offline' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not repeat a request the system has rejected', async () => {
    const { client, pauses } = connect();
    const incomplete = { ...detail, analysis: null, summary: { ...detail.summary, effectiveDate: null } };
    const { attempts } = await send(client, incomplete);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ outcome: 'failure', httpStatus: 422, message: 'The policy system rejected 1 field. Effective date (EFF_DT): required field missing.' });
    expect(pauses).toEqual([]);
  });

  it('reports a reused key without retrying', async () => {
    const { client } = connect();
    await client.sync(detail, { idempotencyKey: 'fixed', approvedBy: 'daniel.okafor' });
    const { attempts } = await client.sync(largeReferral().detail, { idempotencyKey: 'fixed', approvedBy: 'margaret.liang' });
    expect(attempts.map((a) => [a.httpStatus, a.message])).toEqual([[409, 'This request reused a key that belongs to different data. The policy system changed nothing.']]);
  });

  it('keeps the external number when a later update fails', async () => {
    const { pas, client } = connect();
    const first = await send(client, detail);
    pas.setFailureMode('all');
    const second = await send(client, { ...detail, policySync: first.state, summary: { ...detail.summary, coverageLines: ['Commercial property'] } });
    expect(second.state).toMatchObject({ status: 'failed', externalId: 'PAS-7410001', attempts: 4 });
    expect(second.attempts.map((a) => a.attempt)).toEqual([2, 3, 4]);
  });

  it('finds existing records written differently and ranks them', async () => {
    const { client } = connect();
    expect(await client.lookup('Lakefront Self Storage, LLC', '88 Peach St, Erie, PA 16501')).toEqual([{
      recordId: 'PAS-7300455', insured: 'Lakefront Self-Storage, L.L.C.', score: 1, status: 'Expired',
      summary: 'Same name, same address. Commercial property, General liability. Mar 1, 2026 to Mar 1, 2027. Renews March 1.',
    }]);
    const [elsewhere] = await client.lookup('Delmar Print Works', '9 Harbor Road, Mobile, AL 36602');
    expect(elsewhere).toMatchObject({ recordId: 'PAS-7300120', summary: expect.stringContaining('Same name, different address.') });
    expect(elsewhere!.score).toBeLessThan(0.9);
    expect(await client.lookup('Tolland Furniture Company', null)).toEqual([]);
    expect(await client.lookup('The Company, Inc.', null)).toEqual([]);
  });

  it('returns records in our own model, unchanged by the round trip', async () => {
    const { client } = connect();
    expect(await client.search('delmar works')).toEqual([BOOK[0]]);
    expect(await client.records()).toEqual(expect.arrayContaining(BOOK));
    await send(client, detail);
    expect((await client.records())[0]).toEqual({
      recordId: 'PAS-7410001', kind: 'submission', insured: 'Delmar Print Works, LLC', address: '1180 Linden Avenue, Dayton, OH 45410', status: 'Quote in progress', lines: ['Commercial property', 'General liability'],
      effectiveDate: '2027-03-01', expirationDate: '2028-03-01', premium: null, notes: VALID.RMRK_TX, source: 'tarnfield', submissionId: 'SUB-10482', createdAt: '2026-12-30T14:00:00.900Z',
    });
    expect(await client.search('Lakefront marina')).toEqual([BOOK[2]]);
  });

  it('retries reads and throws a named error when the system stays down', async () => {
    const { pas, client, pauses } = connect();
    pas.setFailureMode('all');
    await expect(client.lookup('Delmar', null)).rejects.toMatchObject({ name: 'PolicySystemError', httpStatus: 503, message: 'The policy system is unavailable (503). Retry when the system is back.' });
    await expect(client.records()).rejects.toBeInstanceOf(PolicySystemError);
    expect(pauses).toEqual([300, 600, 300, 600]);
  });

  it('describes the connection', async () => {
    const { pas, client } = connect();
    const { attempts } = await send(client, detail);
    expect(await client.status()).toEqual({ status: 'connected', endpoint: POLICY_ENDPOINT, lastCheckedAt: '2026-12-30T14:00:00.300Z', averageLatencyMs: 300 });
    const slow = { ...attempts[0]!, latencyMs: 600 };
    expect(await client.status([slow])).toMatchObject({ status: 'connected', averageLatencyMs: 450 });
    expect(await client.status([slow, { ...slow, outcome: 'failure', httpStatus: 503 }])).toMatchObject({ status: 'degraded' });
    pas.setFailureMode('all');
    expect(await client.status()).toMatchObject({ status: 'offline' });
    const { client: cut } = connect({ transport: () => ({ fetch: () => Promise.reject(new Error('down')) }) });
    expect(await cut.status()).toMatchObject({ status: 'offline', averageLatencyMs: null });
  });

  it('works out the state from stored attempts', () => {
    const attempt = (outcome: PolicySyncAttempt['outcome'], idempotencyKey: string, id: string | null): PolicySyncAttempt => ({
      id: 'a', submissionId: 'SUB-1', insured: 'X', at: '2026-12-30T14:00:00.000Z', attempt: 1, idempotencyKey, outcome, httpStatus: outcome === 'failure' ? 503 : 201, latencyMs: 1, message: '', request: {}, response: id ? { PAS_REC_ID: id } : {},
    });
    expect(policySyncState([], 'k1')).toEqual({ status: 'not_synced', externalId: null, lastAttemptAt: null, attempts: 0 });
    const success = attempt('success', 'k1', 'PAS-7410001');
    expect(policySyncState([success], 'k1')).toMatchObject({ status: 'synced', externalId: 'PAS-7410001' });
    expect(policySyncState([success], 'k2')).toMatchObject({ status: 'out_of_date', externalId: 'PAS-7410001' });
    expect(policySyncState([success, attempt('failure', 'k2', null)], 'k2')).toMatchObject({ status: 'failed', externalId: 'PAS-7410001', attempts: 2 });
  });
});
