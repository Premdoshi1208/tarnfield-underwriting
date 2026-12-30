/**
 * The workspace, driven through its own routes on a real SQLite database. The
 * seed is a handful of hand-written cases and the pipeline answers at once.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type {
  AnalysisResponse, AuditEventsResponse, BootstrapResponse, BrokerReplyPreview, CreateSubmissionResponse, DecisionResponse, DecisionsResponse, DocumentResponse, GuideResponse,
  PolicyPreviewResponse, PolicyStatusResponse, PolicySyncResponse, RunResponse, SubmissionResponse, SubmissionsResponse, TasksResponse,
} from '../../src/shared/api';
import type { ChangeSet, ClaimRow, FactValue, LocationRow, Metrics, RuleFinding } from '../../src/shared/domain';
import { CURRENT_GUIDE } from '../../src/shared/guide';
import type { SeedCase, SeedIndex } from '../../src/shared/seed';
import { ModelUnavailableError } from '../../src/worker/ai';
import type { ModelGateway } from '../../src/worker/contracts';

vi.mock('cloudflare:workers', () => ({ DurableObject: Object }));
vi.spyOn(console, 'log').mockImplementation(() => undefined);

import { hashOf, sha256 } from '../../src/worker/workspace/canonical';
import { openWorkspace } from '../../src/worker/workspace/context';
import { chainSeedEvents, hashEvent, verifyChain } from '../../src/worker/workspace/events';
import { createTimeShift, shiftTimestamps } from '../../src/worker/workspace/time-shift';
import {
  AGENTS, ANCHOR, approveRequest, CREATED, decide, DECIDED, DISCREPANT, EVER, INCOMPLETE, LARGE, letterFor, newRun, PREPARED, promptPipeline, READY, RECEIVED, seedCase, seedCases, syncedCase, TestWorkspace, UNPREPARED,
  upload, withStep,
} from './workspace-fixtures';

describe('time shift', () => {
  const shift = createTimeShift(ANCHOR, new Date(CREATED));

  it('keeps the time of day and the distance from the anchor in business days', () => {
    expect(shift('2026-12-30T09:30:00.000Z')).toBe('2027-01-14T09:30:00.000Z');
    expect(shift('2026-12-29T14:12:00.000Z')).toBe('2027-01-13T14:12:00.000Z');
    // Four business days before the anchor, across a weekend on both sides.
    expect(shift('2026-12-24T08:00:00.000Z')).toBe('2027-01-08T08:00:00.000Z');
    // Due dates lie after the anchor.
    expect(shift('2027-01-01T14:12:00.000Z')).toBe('2027-01-18T14:12:00.000Z');
  });

  it('leaves nothing that already happened in the future', () => {
    const early = createTimeShift(ANCHOR, new Date('2027-01-14T08:00:00.000Z'), '2026-12-30T21:40:00.000Z');
    expect(early('2026-12-30T21:40:00.000Z')).toBe('2027-01-13T21:40:00.000Z');
    const sunday = createTimeShift(ANCHOR, new Date('2027-01-17T23:00:00.000Z'));
    expect(sunday(ANCHOR)).toBe('2027-01-15T22:00:00.000Z');
  });

  it('moves timestamps only, never dates or text', () => {
    const value = { at: RECEIVED, effectiveDate: '2027-03-01', note: `Received ${RECEIVED}`, list: [PREPARED, 7, null] };
    expect(shiftTimestamps(value, shift)).toEqual({ ...value, at: '2027-01-13T14:12:00.000Z', list: ['2027-01-13T15:03:00.000Z', 7, null] });
  });
});

describe('seeded values made from dates', () => {
  it('still fit the record in the policy system after the dates have moved', async () => {
    const app = await TestWorkspace.create({ cases: [syncedCase()] });
    const { decisions, policySync } = await app.detail(DECIDED);
    expect(decisions[0]!.at).toBe('2027-01-13T15:03:00.000Z');
    expect(policySync).toEqual({ status: 'synced', externalId: 'PAS-7410001', lastAttemptAt: '2027-01-13T15:03:00.000Z', attempts: 1 });
    const { payload, idempotencyKey } = (await app.get<PolicyPreviewResponse>(`/submissions/${DECIDED}/policy`)).body;
    expect(payload.UW_DCSN_DT).toBe('01/13/2027');
    const { attempts } = (await app.get<PolicyStatusResponse>('/policy')).body;
    expect(attempts).toMatchObject([{ idempotencyKey, request: { headers: { 'idempotency-key': idempotencyKey }, body: payload } }]);
    expect((await app.events(DECIDED)).find((event) => event.type === 'policy.sync_succeeded')!.data).toEqual({ idempotencyKey });
  });

  it('still prove which analysis an event is about', async () => {
    const app = await TestWorkspace.create({ cases: [syncedCase()] });
    const { analysis } = await app.detail(DECIDED);
    expect(analysis!.createdAt).toBe('2027-01-13T15:03:00.000Z');
    expect((await app.events(DECIDED)).find((event) => event.type === 'analysis.recorded')!.data.hash).toBe(hashOf(analysis));
    expect(await app.verify()).toMatchObject({ ok: true });
  });
});

describe('audit chain', () => {
  it('starts with the seeded history in time order and continues with live events', async () => {
    const app = await TestWorkspace.create();
    await app.post(`/submissions/${READY}/notes`, { text: 'Called the broker.' });
    const events = (await app.events()).toReversed();
    expect(events.map((event) => event.seq)).toEqual(events.map((_, position) => position + 1));
    expect(events.map((event) => event.at)).toEqual(events.map((event) => event.at).toSorted());
    expect(events.filter((event) => event.origin === 'seed')).toHaveLength(11);
    expect(events.slice(11).map((event) => event.type)).toEqual(['workspace.created', 'note.added']);
    expect(await app.verify()).toMatchObject({ ok: true, eventsChecked: 13, headHash: events.at(-1)!.hash, brokenAtSeq: null });
    // Seeded events are computed, not stored.
    expect(app.rows('events')).toBe(2);
  });

  it('finds an event that was changed, removed, moved or replaced', () => {
    const chain = chainSeedEvents(seedCases().flatMap((seed) => seed.events));
    const brokenAt = (events: typeof chain) => verifyChain(events, new Date(CREATED)).brokenAtSeq;
    expect(brokenAt(chain)).toBeNull();
    expect(brokenAt(chain.with(4, { ...chain[4]!, summary: 'Nothing to see here.' }))).toBe(5);
    expect(brokenAt(chain.toSpliced(6, 1))).toBe(7);
    expect(brokenAt([chain[1]!, chain[0]!, ...chain.slice(2)])).toBe(1);
    // A forged event with a matching hash of its own still breaks the link from the next one.
    const { prevHash, hash: _hash, ...forged } = { ...chain[2]!, summary: 'Forged.' };
    expect(brokenAt(chain.with(2, { ...forged, prevHash, hash: hashEvent(prevHash, forged) }))).toBe(4);
  });

  /** One decision, one correction, one analysis and one version of the guide, all made here. */
  async function workspaceWithRecords(): Promise<TestWorkspace> {
    const app = await TestWorkspace.create();
    await app.post(`/submissions/${LARGE}/facts/declared_tiv/correct`, { value: '$33.5M', reason: 'The broker confirmed it by phone.', analysisVersion: 1 });
    await app.settle();
    await decide(app, READY, 'daniel.okafor');
    await app.post('/guide/versions', { baseVersion: CURRENT_GUIDE.version, changeNote: 'Lower authority for property.', edits: [{ ruleId: 'PR-01', params: { limit: 15_000_000 } }] }, { as: 'elena.vasquez' });
    return app;
  }

  it('is append-only in the database itself, like every record it names', async () => {
    const app = await workspaceWithRecords();
    for (const table of ['events', 'decisions', 'corrections', 'analyses', 'guides']) {
      expect(app.rows(table), table).toBeGreaterThan(0);
      for (const change of [`UPDATE ${table} SET body = '{}'`, `DELETE FROM ${table}`, `INSERT OR REPLACE INTO ${table} SELECT * FROM ${table}`]) expect(() => app.sql.run(change)).toThrow(`${table} is append-only`);
    }
    // Neither does a new row push out an old one that shares its key.
    expect(() => app.sql.run("INSERT OR REPLACE INTO decisions (id, submission_id, idempotency_key, request_hash, body) SELECT 'dec-other', submission_id, idempotency_key, '', '{}' FROM decisions")).toThrow('decisions is append-only');
    expect(await app.verify()).toMatchObject({ ok: true, recordsChecked: 4, recordProblem: null });
  });

  it.each([
    ['decisions', 'steady margins', 'falling margins', `The decision "proceed to quote" of Daniel Okafor on ${READY}`],
    ['corrections', 'by phone', 'in writing', `A correction by Priya Raman on ${LARGE}`],
    ['analyses', 'Harbor Point', 'Harbour Point', `Version 2 of ${LARGE}`],
    ['guides', '$15 million', '$50 million', 'Version 2026.3 of the appetite guide'],
  ])('shows that something in %s was changed later', async (table, before, after, record) => {
    const app = await workspaceWithRecords();
    app.sql.run(`DROP TRIGGER ${table}_no_update`);
    app.sql.run(`UPDATE ${table} SET body = replace(body, ?, ?)`, before, after);
    expect(await app.verify()).toMatchObject({ ok: false, brokenAtSeq: null, recordProblem: `${record} differs from its entry in the log.` });
  });

  it('notices when the newest events are gone, although the rest still links up', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor');
    const { seq } = (await app.events(READY)).find((event) => event.type === 'decision.recorded')!;
    app.sql.run('DROP TRIGGER events_no_delete');
    app.sql.run('DELETE FROM events WHERE seq >= ?', seq);
    expect(await app.verify()).toMatchObject({ ok: false, brokenAtSeq: null, recordProblem: `The decision "proceed to quote" of Daniel Okafor on ${READY} has no entry in the log.` });
  });

  it('exposes a change made behind the back of the application', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor');
    const { seq } = (await app.events(READY)).find((event) => event.type === 'decision.recorded')!;
    app.sql.run('DROP TRIGGER events_no_update');
    app.sql.run("UPDATE events SET body = replace(body, 'Daniel Okafor', 'Rachel Stein') WHERE seq = ?", seq);
    expect(await app.verify()).toMatchObject({ ok: false, brokenAtSeq: seq, eventsChecked: seq - 1 });
  });

  it('can be filtered by text, category, person, submission and day', async () => {
    const app = await TestWorkspace.create();
    await app.post(`/submissions/${READY}/notes`, { text: 'Called the broker.' }, { as: 'daniel.okafor' });
    const total = async (query: string) => (await app.get<AuditEventsResponse>(`/audit/events?${query}`)).body.total;
    expect(await total('q=delmar')).toBe(3);
    expect(await total('category=agent')).toBe(5);
    expect(await total('actor=daniel.okafor')).toBe(1);
    expect(await total(`submission=${LARGE}`)).toBe(2);
    expect(await total('from=2027-01-14')).toBe(2);
    expect(await total('to=2027-01-13')).toBe(11);
    const { at } = (await app.events())[0]!;
    const toTheSecond = at.replace(/\.\d+Z$/, 'Z');
    expect(await total(`from=${toTheSecond}`)).toBe(1);
    expect(await total(`from=${at}&to=${at}`)).toBe(1);
    const page = (await app.get<AuditEventsResponse>('/audit/events?limit=2&offset=1')).body;
    expect(page).toMatchObject({ total: 13, chain: { length: 13 } });
    expect(page.events.map((event) => event.seq)).toEqual([12, 11]);
    // Events are compared as text, so a day in words or a time in another zone would give a wrong list.
    for (const day of ['yesterday', '01/14/2027', '2027-01-14T18:00:00+01:00']) expect((await app.get(`/audit/events?from=${encodeURIComponent(day)}`)).status, day).toBe(400);
  });
});

describe('copy-on-write over the seed', () => {
  it('stores nothing for submissions that were only read', async () => {
    const app = await TestWorkspace.create();
    await app.detail(READY);
    await app.get('/submissions');
    await app.get('/tasks');
    for (const table of ['submissions', 'records', 'analyses', 'runs', 'corrections', 'decisions']) expect(app.rows(table), table).toBe(0);
  });

  it('stores a seeded submission on its first change and leaves the others alone', async () => {
    const app = await TestWorkspace.create();
    const before = await app.detail(READY);
    expect(before.summary).toMatchObject({ receivedAt: '2027-01-13T14:12:00.000Z', effectiveDate: '2027-03-01', touched: false, version: 4 });
    const { body: after } = await app.post<SubmissionResponse>(`/submissions/${READY}/notes`, { text: 'Called the broker.' });
    expect(after.summary).toMatchObject({ touched: true, version: 5 });
    expect(after.notes).toMatchObject([{ text: 'Called the broker.', byName: 'Priya Raman' }]);
    expect(after.analysis).toEqual(before.analysis);
    expect(app.rows('submissions')).toBe(1);
    const { submissions } = (await app.get<SubmissionsResponse>('/submissions')).body;
    expect(submissions).toHaveLength(6);
    expect(submissions.filter((submission) => submission.touched).map((submission) => submission.id)).toEqual([READY]);
  });

  it('keeps two workspaces apart', async () => {
    const [mine, theirs] = await Promise.all([TestWorkspace.create(), TestWorkspace.create()]);
    await decide(mine, READY, 'daniel.okafor');
    expect((await mine.detail(READY)).summary.status).toBe('quoted');
    expect((await theirs.detail(READY)).summary).toMatchObject({ status: 'ready', touched: false });
    expect(await theirs.events(READY)).toHaveLength(2);
    expect(theirs.rows('decisions')).toBe(0);
  });

  it('opens again from what is stored, without the seed cases', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor');
    const headBefore = app.current.events.head();
    app.current = (await openWorkspace(app.platform))!;
    expect(app.current.events.head()).toEqual(headBefore);
    expect((await app.detail(READY)).decisions).toHaveLength(1);
    expect(await app.verify()).toMatchObject({ ok: true });
  });
});

describe('decisions', () => {
  const refused: Array<[string, string, string, Record<string, unknown>, number, string]> = [
    ['an assistant', READY, 'priya.raman', {}, 403, 'forbidden'],
    ['compliance', READY, 'elena.vasquez', {}, 403, 'forbidden'],
    ['a senior who would refer it further up', LARGE, 'margaret.liang', { type: 'refer' }, 403, 'forbidden'],
    ['a value above the authority of the underwriter', LARGE, 'daniel.okafor', { overrideReason: 'I know this insured very well.' }, 403, 'authority_exceeded'],
    ['a decline above the authority of the underwriter', LARGE, 'daniel.okafor', { type: 'decline' }, 403, 'authority_exceeded'],
    ['a submission that was never prepared', UNPREPARED, 'daniel.okafor', {}, 409, 'invalid_transition'],
    ['a submission that is already decided', DECIDED, 'daniel.okafor', {}, 409, 'invalid_transition'],
    ['an analysis that has been replaced', READY, 'daniel.okafor', { analysisVersion: 7 }, 409, 'stale_analysis'],
    ['a submission that has changed since', READY, 'daniel.okafor', { submissionVersion: 3 }, 409, 'conflict'],
    ['an override without a reason', READY, 'daniel.okafor', { type: 'decline' }, 422, 'override_required'],
    ['an override with a token reason', READY, 'daniel.okafor', { type: 'decline', overrideReason: 'Because.' }, 422, 'override_required'],
    ['an open item that was not acknowledged', DISCREPANT, 'daniel.okafor', {}, 400, 'invalid_request'],
    ['a reason that says nothing', READY, 'daniel.okafor', { reason: 'Fine.' }, 400, 'invalid_request'],
    ['a decision that nobody confirmed', READY, 'daniel.okafor', { confirmed: false }, 400, 'invalid_request'],
  ];

  it.each(refused)('refuses %s and records the attempt', async (_reason, id, as, changes, status, code) => {
    const app = await TestWorkspace.create();
    const before = await app.detail(id, as);
    const { status: answered, body } = await decide(app, id, as, changes);
    expect([answered, body.error?.code]).toEqual([status, code]);
    expect(app.rows('decisions')).toBe(0);
    expect((await app.detail(id, as)).summary).toEqual(before.summary);
    const [last] = await app.events(id);
    expect(last).toMatchObject({ type: 'decision.blocked', actor: { id: as }, data: { code } });
    expect(last!.summary).toContain(body.error!.message);
  });

  it('leaves a file to a senior when the guide asks for one, whatever its value', async () => {
    const app = await TestWorkspace.create({ cases: [seedCase({ id: READY, insured: 'Delmar Print Works LLC', status: 'ready', tiv: 12_400_000, action: 'consider_referral', authority: 'senior_underwriter' })] });
    for (const type of ['quote', 'decline']) {
      const { status, body } = await decide(app, READY, 'daniel.okafor', { type, overrideReason: 'I know this insured very well.' });
      expect([status, body.error]).toMatchObject([403, { code: 'authority_exceeded', message: 'The appetite guide asks for senior authority on this file. Refer it to a senior underwriter.' }]);
    }
    expect((await decide(app, READY, 'daniel.okafor', { type: 'refer', reason: 'The guide asks for a senior here.' })).status).toBe(200);
    expect((await decide(app, READY, 'margaret.liang', { type: 'decline' })).body.decision).toMatchObject({ decidedBy: 'margaret.liang', disagreedWithSuggestion: false });
  });

  it('lets only a senior quote what the guide excludes, with an explanation', async () => {
    const excluded: RuleFinding = {
      ruleId: 'GL-03', guideVersion: CURRENT_GUIDE.version, title: 'Critical products', section: 'liability', effect: 'decline', outcome: 'triggered',
      explanation: 'A third of the parts go into aircraft.', method: 'model_judgement', probability: 0.97, evidence: [], factIds: [],
    };
    const app = await TestWorkspace.create({ cases: [seedCase({ id: READY, insured: 'Kessler Machine Shop, Inc.', status: 'ready', tiv: 9_400_000, action: 'consider_decline', rules: [excluded] })] });
    const overrideReason = 'The aircraft work is excluded by endorsement.';
    expect(await decide(app, READY, 'daniel.okafor', { overrideReason })).toMatchObject({ status: 403, body: { error: { code: 'authority_exceeded', message: 'The appetite guide excludes this file. Decline it, or refer it to a senior underwriter for an exception.' } } });
    expect((await app.detail(READY, 'daniel.okafor')).allowedDecisions.filter(({ allowed }) => allowed).map(({ type }) => type)).toEqual(['refer', 'decline', 'request_information', 'return_to_assistant']);
    expect((await decide(app, READY, 'margaret.liang')).body.error?.code).toBe('override_required');
    expect((await decide(app, READY, 'margaret.liang', { overrideReason })).body.decision).toMatchObject({ type: 'quote', decidedBy: 'margaret.liang', disagreedWithSuggestion: true, overrideReason });
  });

  it('goes by the rules that were checked when the preparation did not finish', async () => {
    const seed = seedCase({ id: READY, insured: 'Ridgeway Foods, Inc.', status: 'failed', tiv: 12_400_000, action: 'quote_review', rules: [{
      ruleId: 'CT-01', guideVersion: CURRENT_GUIDE.version, title: 'Coastal wind', section: 'catastrophe', effect: 'refer', outcome: 'triggered',
      explanation: 'The plant is 4 miles from the coast.', method: 'deterministic', evidence: [], factIds: [],
    }] });
    const app = await TestWorkspace.create({ cases: [{ ...seed, analyses: seed.analyses.map((analysis) => ({ ...analysis, status: 'partial', recommendation: null })) }] });
    expect((await decide(app, READY, 'daniel.okafor')).body.error).toMatchObject({ code: 'authority_exceeded', message: 'The appetite guide asks for senior authority on this file. Refer it to a senior underwriter.' });
    expect((await decide(app, READY, 'margaret.liang')).body.decision).toMatchObject({ type: 'quote', suggestionAtDecision: null });
  });

  it('refuses an analysis made with an older guide, until it is run again', async () => {
    const app = await TestWorkspace.create();
    await app.post('/guide/versions', { baseVersion: CURRENT_GUIDE.version, changeNote: 'Lower authority for property.', edits: [{ ruleId: 'PR-01', params: { limit: 15_000_000 } }] }, { as: 'elena.vasquez' });
    expect((await app.detail(READY)).stale).toMatchObject({ isStale: true });
    expect(await decide(app, READY, 'daniel.okafor')).toMatchObject({ status: 409, body: { error: { code: 'stale_analysis' } } });
    await app.post(`/submissions/${READY}/analyze`, { mode: 'auto' });
    await app.settle();
    expect(await app.detail(READY)).toMatchObject({ stale: { isStale: false }, analysis: { version: 2, trigger: 'guide_change' } });
    expect((await decide(app, READY, 'daniel.okafor')).status).toBe(200);
  });

  it('needs a reason, a confirmation and an idempotency key', async () => {
    const app = await TestWorkspace.create();
    expect((await decide(app, READY, 'daniel.okafor', { reason: 'Fine.' })).body.error).toMatchObject({ code: 'invalid_request', fields: { reason: 'Give a reason of at least 15 characters.' } });
    expect((await decide(app, READY, 'daniel.okafor', { confirmed: false })).body.error?.fields).toEqual({ confirmed: 'Confirm the decision before it is recorded.' });
    expect((await decide(app, READY, 'daniel.okafor', {}, '')).body.error?.code).toBe('invalid_request');
    expect(app.rows('decisions')).toBe(0);
  });

  it('stores the decision with a fingerprint of the evidence', async () => {
    const app = await TestWorkspace.create();
    const { status, body } = await decide(app, READY, 'daniel.okafor', { conditions: ['Annual sprinkler test.'], reason: 'Good account inside PR-01 authority.' });
    expect(status).toBe(200);
    const { snapshot, ...decision } = body.decision;
    expect(decision).toMatchObject({ type: 'quote', final: true, decidedBy: 'daniel.okafor', tivAtDecision: 12_400_000, authorityLimit: 20_000_000, disagreedWithSuggestion: false, overrideReason: null, ruleIdsCited: ['PR-01'], conditions: ['Annual sprinkler test.'] });
    const { hash, ...content } = snapshot;
    expect(hash).toBe(hashOf(content));
    expect(content).toMatchObject({ analysisVersion: 1, guideVersion: CURRENT_GUIDE.version, documents: [{ filename: 'Application.pdf' }], recommendation: { action: 'quote_review' } });
    expect(body.detail.summary).toMatchObject({ status: 'quoted', decision: 'quote', underwriterId: 'daniel.okafor' });
    expect(body.detail.summary.decidedAt).not.toBeNull();
    expect((await app.events(READY)).slice(0, 2).map((event) => event.type)).toEqual(['submission.status_changed', 'decision.recorded']);
  });

  it('accepts open items once they are acknowledged', async () => {
    const app = await TestWorkspace.create();
    const { body } = await decide(app, DISCREPANT, 'daniel.okafor', { acknowledgedIssueIds: ['conflict:tiv', 'made:up'] });
    expect(body.decision).toMatchObject({ acknowledgedIssueIds: ['conflict:tiv'], snapshot: { openIssues: [{ id: 'conflict:tiv', severity: 'material' }] } });
  });

  it('marks and explains a departure from the suggestion', async () => {
    const app = await TestWorkspace.create();
    const { body } = await decide(app, READY, 'daniel.okafor', { type: 'decline', overrideReason: 'The owner is under investigation for fraud.' });
    expect(body.decision).toMatchObject({ disagreedWithSuggestion: true, suggestionAtDecision: 'quote_review', overrideReason: 'The owner is under investigation for fraud.' });
    expect(body.detail.summary).toMatchObject({ status: 'declined', overridden: true });
    expect((await app.events(READY)).map((event) => event.type)).toContain('decision.override');
  });

  it('answers a repeated confirmation with the original decision', async () => {
    const app = await TestWorkspace.create();
    const request = { type: 'quote', reason: 'Good account with steady margins.', analysisVersion: 1, submissionVersion: 4, confirmed: true };
    const send = (changes = {}) => app.post<DecisionResponse>(`/submissions/${READY}/decision`, { ...request, ...changes }, { as: 'daniel.okafor', key: 'confirmation-1' });
    const [first, second] = await Promise.all([send(), send()]);
    expect([first.body.replayed, second.body.replayed].sort()).toEqual([false, true]);
    expect(second.body.decision).toEqual(first.body.decision);
    expect(app.rows('decisions')).toBe(1);
    expect(await send({ reason: 'A completely different reason.' })).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    expect(app.rows('decisions')).toBe(1);
    expect((await app.events(READY))[0]).toMatchObject({ type: 'decision.blocked', data: { code: 'conflict' } });
  });

  it('hands a referral to a senior, whose decision closes the task', async () => {
    const app = await TestWorkspace.create();
    const referred = await decide(app, LARGE, 'daniel.okafor', { type: 'refer', reason: 'Above my authority, see PR-01.' });
    expect(referred.body.detail).toMatchObject({ summary: { status: 'referred' }, tasks: [{ type: 'referral', status: 'open', assigneeId: 'margaret.liang' }] });
    const { tasks } = (await app.get<TasksResponse>('/tasks', { as: 'margaret.liang' })).body;
    expect(tasks).toMatchObject([{ title: 'Referral: Harbor Point Hotels LLC', submission: { id: LARGE } }]);

    expect((await decide(app, LARGE, 'daniel.okafor', { type: 'decline' })).body.error).toMatchObject({ code: 'forbidden' });
    const settled = await decide(app, LARGE, 'margaret.liang');
    expect(settled.body.decision).toMatchObject({ decidedByRole: 'senior_underwriter', disagreedWithSuggestion: false });
    expect(settled.body.detail).toMatchObject({ summary: { status: 'quoted' }, tasks: [{ status: 'done' }] });
    expect((await app.events(LARGE)).filter((event) => event.type.startsWith('task.')).map((event) => event.type)).toEqual(['task.completed', 'task.created']);
  });

  it('sends work back to the assistant until it is prepared again', async () => {
    const app = await TestWorkspace.create();
    const returned = await decide(app, READY, 'daniel.okafor', { type: 'return_to_assistant', reason: 'Please check the roof age first.' });
    expect(returned.body.detail).toMatchObject({ summary: { status: 'returned', decidedAt: null }, tasks: [{ type: 'returned', status: 'open', assigneeId: 'priya.raman', detail: 'Please check the roof age first.' }] });
    await app.post(`/submissions/${READY}/analyze`);
    await app.settle();
    expect(await app.detail(READY)).toMatchObject({ summary: { status: 'ready' }, tasks: [{ status: 'done' }] });
  });

  it('are listed newest first, without the evidence', async () => {
    const app = await TestWorkspace.create({ cases: [syncedCase(), ...seedCases().filter(({ summary }) => summary.id === READY)] });
    await decide(app, READY, 'daniel.okafor');
    const { decisions } = (await app.get<DecisionsResponse>('/decisions')).body;
    expect(decisions).toMatchObject([
      { submissionId: READY, insured: 'Delmar Print Works LLC', type: 'quote', decidedByName: 'Daniel Okafor', suggestionAtDecision: 'quote_review', analysisVersion: 1, guideVersion: CURRENT_GUIDE.version },
      { submissionId: DECIDED, insured: 'Bayline Medical Offices', type: 'quote' },
    ]);
    expect(decisions[0]).not.toHaveProperty('snapshot');
  });

  it('can only be reached from the route a person calls', () => {
    const root = join(import.meta.dirname, '../../src/worker');
    const imports = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.ts')).flatMap((path) =>
      [...readFileSync(join(root, path), 'utf8').matchAll(/(?:from|import\() ?'(\.[^']*)'/g)].map((match) => ({ path, imported: join(dirname(path), match[1]!) })));
    expect(imports.filter(({ imported }) => imported === 'workspace/decisions').map(({ path }) => path)).toEqual(['workspace/routes/submissions.ts']);
    // The agents and the model client know nothing of the workspace, except how to hash a value.
    const reached = imports.filter(({ path, imported }) => /^(?:agents|ai)\//.test(path) && imported.startsWith('workspace/'));
    expect(reached.filter(({ imported }) => imported !== 'workspace/canonical')).toEqual([]);
  });
});

describe('preparation', () => {
  it('runs in the background and records one event per agent step', async () => {
    const app = await TestWorkspace.create();
    const { status, body } = await app.post<RunResponse>(`/submissions/${UNPREPARED}/analyze`, { mode: 'live' });
    expect(status).toBe(202);
    expect(body.run).toMatchObject({ status: 'queued', mode: 'live', analysisVersion: 1, trigger: 'initial', startedBy: 'priya.raman' });
    expect(app.wakeUps).toBe(1);
    expect((await app.detail(UNPREPARED)).summary.status).toBe('processing');
    // Asking twice does not start a second run.
    expect((await app.post<RunResponse>(`/submissions/${UNPREPARED}/analyze`)).body.run?.id).toBe(body.run!.id);

    await app.settle();
    const detail = await app.detail(UNPREPARED);
    expect(detail).toMatchObject({ summary: { status: 'needs_info', analysisVersion: 1, insured: 'Prairie Paper Goods Inc.', tiv: 5_000_000 }, latestRun: { status: 'complete' }, analysisVersions: [{ version: 1, openIssues: 1 }] });
    const types = (await app.events(UNPREPARED)).toReversed().map((event) => event.type).slice(1);
    expect(types).toEqual(['submission.status_changed', 'run.started', ...AGENTS.map(() => 'run.step_completed'), 'broker.draft_generated', 'analysis.recorded', 'run.completed', 'submission.status_changed']);
    expect(app.sent.filter((message) => message.type === 'run').at(-1)).toMatchObject({ run: { status: 'complete' } });
    expect(await app.verify()).toMatchObject({ ok: true });
  });

  it('works on two submissions at a time', async () => {
    let active = 0;
    let most = 0;
    const app = await TestWorkspace.create({
      pipeline: async (input, deps) => {
        most = Math.max(most, (active += 1));
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        return promptPipeline(input, deps);
      },
    });
    const ids = [INCOMPLETE, READY, LARGE, DISCREPANT, UNPREPARED];
    const { body } = await app.post<SubmissionsResponse>('/submissions/bulk', { ids, action: { type: 'analyze' } });
    expect(body.submissions.filter((submission) => submission.status === 'processing')).toHaveLength(5);
    await app.settle();
    expect(most).toBe(2);
    expect(app.current.runs.hasPending()).toBe(false);
    expect((await app.get<SubmissionsResponse>('/submissions')).body.submissions.some((submission) => submission.status === 'processing')).toBe(false);
  });

  it('leaves the rest of a long queue to the next alarm', async () => {
    const app = await TestWorkspace.create();
    await app.post('/submissions/bulk', { ids: [INCOMPLETE, READY, LARGE, DISCREPANT], action: { type: 'analyze' } });
    const prepared = () => app.current.submissions.runs().filter((run) => run.status === 'complete').length;
    await app.current.runs.drain(EVER, 3);
    expect(prepared()).toBe(3);
    expect(app.current.runs.hasPending()).toBe(true);
    await app.current.runs.drain(EVER, 3);
    expect(prepared()).toBe(4);
    expect(app.current.runs.hasPending()).toBe(false);
  });

  it('shows progress at once but seldom writes it down', async () => {
    const seen: string[] = [];
    const app = await TestWorkspace.create({
      pipeline: async (input, deps) => {
        const run = newRun(input);
        for (let tick = 0; tick < 100; tick += 1) await deps.onProgress(withStep(run, 'intake', 'running'));
        seen.push((await app.get<RunResponse>(`/submissions/${READY}/run`)).body.run!.steps[0]!.status);
        return promptPipeline(input, deps);
      },
    });
    let writes = 0;
    const { run } = app.sql;
    app.sql.run = (sql, ...params) => {
      if (/ runs /.test(sql)) writes += 1;
      run(sql, ...params);
    };
    await app.post(`/submissions/${READY}/analyze`);
    // Ten ticks a second instead of one a second.
    const { now } = app.platform;
    const start = now().getTime();
    let calls = 0;
    app.platform.now = () => new Date(start + (calls += 1) * 100);
    await app.settle();
    expect(seen).toEqual(['running']);
    // The queued run, its start, seven finished steps, the result, and a save every five seconds in between.
    expect(writes).toBeLessThan(16);
  });

  it('continues after a restart and then reuses earlier answers', async () => {
    const modes: string[] = [];
    let isFirst = true;
    const app = await TestWorkspace.create({
      pipeline: async (input, deps) => {
        modes.push(input.mode);
        if (!isFirst) return promptPipeline(input, deps);
        isFirst = false;
        await deps.onProgress(withStep(newRun(input), 'intake', 'complete'));
        return new Promise<never>(() => undefined);
      },
    });
    await app.post(`/submissions/${READY}/analyze`, { mode: 'live' });
    void app.settle();
    await vi.waitFor(() => expect(modes).toEqual(['live']));
    // The object is evicted. A new one opens the same database, and its alarm fires again.
    app.current = (await openWorkspace(app.platform))!;
    expect(app.current.runs.hasPending()).toBe(true);
    await app.settle();
    expect(modes).toEqual(['live', 'auto']);
    expect(await app.detail(READY)).toMatchObject({ analysis: { version: 2 }, latestRun: { status: 'complete' }, summary: { status: 'ready' } });
    expect((await app.events(READY)).filter((event) => event.type === 'run.started').map((event) => event.data.attempt)).toEqual([2, 1]);
    expect((await app.events(READY)).find((event) => event.type === 'run.requeued')).toMatchObject({
      actor: { kind: 'system' }, summary: 'Preparation of version 2 stopped because the service restarted. It will be tried again, reusing the work that was finished.', data: { attempts: 1 },
    });
  });

  it('gives up after two attempts and keeps the evidence', async () => {
    let attempts = 0;
    const app = await TestWorkspace.create({ pipeline: async () => { attempts += 1; throw new Error('out of memory'); } });
    const before = await app.detail(READY);
    await app.post(`/submissions/${READY}/analyze`);
    await app.settle();
    expect(attempts).toBe(2);
    const after = await app.detail(READY);
    expect(after).toMatchObject({ summary: { status: 'failed' }, latestRun: { status: 'failed', analysisVersion: 2 } });
    expect(after.latestRun!.steps.every((step) => step.status === 'skipped')).toBe(true);
    expect(after.latestRun!.error).toBe('Preparation stopped after 2 attempts. The documents and earlier versions are unchanged. Review the file by hand, or run it again.');
    expect([after.documents, after.analysis]).toEqual([before.documents, before.analysis]);
    const attempted = (await app.events(READY)).toReversed().map((event) => event.type).filter((type) => type.startsWith('run.'));
    expect(attempted).toEqual(['run.started', 'run.requeued', 'run.started', 'run.failed']);
    // The number of the failed version is not used again.
    app.platform.modules.agents.runPipeline = promptPipeline;
    expect((await app.post<RunResponse>(`/submissions/${READY}/analyze`)).body.run?.analysisVersion).toBe(3);
    await app.settle();
    expect((await app.detail(READY)).summary.status).toBe('ready');
  });
});

describe('preparing a file that others are working on', () => {
  it('leaves a referral with the senior, whether the run works or fails', async () => {
    const app = await TestWorkspace.create();
    await decide(app, LARGE, 'daniel.okafor', { type: 'refer', reason: 'Above my authority, see PR-01.' });
    for (const pipeline of [promptPipeline, async () => { throw new Error('out of memory'); }]) {
      app.platform.modules.agents.runPipeline = pipeline;
      await app.post(`/submissions/${LARGE}/analyze`);
      await app.settle();
      expect(await app.detail(LARGE)).toMatchObject({ summary: { status: 'referred' }, tasks: [{ type: 'referral', status: 'open' }] });
    }
    expect((await app.detail(LARGE)).latestRun?.status).toBe('failed');
    expect((await decide(app, LARGE, 'margaret.liang')).status).toBe(200);
  });

  it('keeps waiting for the answer to a question in somebody\'s own words', async () => {
    const app = await TestWorkspace.create();
    const question = { subject: 'One question', body: 'Is the paint booth still in use?', analysisVersion: 1, draftSavedAt: null };
    expect((await app.post<SubmissionResponse>(`/submissions/${READY}/broker-draft/approve`, question)).body.summary.status).toBe('awaiting_broker');
    await app.post(`/submissions/${READY}/analyze`);
    await app.settle();
    expect((await app.detail(READY)).summary.status).toBe('awaiting_broker');
    await app.call('POST', `/submissions/${READY}/broker-reply`, { form: upload('reply', { body: 'It was removed in 2021.' }) });
    await app.settle();
    expect((await app.detail(READY)).summary.status).toBe('ready');
  });

  it('keeps waiting for an item that was asked for, even if it does not block the file', async () => {
    const open = seedCase({ id: READY, insured: 'Delmar Print Works LLC', status: 'ready', tiv: 12_400_000, action: 'quote_review', open: ['missing:sprinklers'] });
    const app = await TestWorkspace.create({ cases: [open] });
    await approveRequest(app, READY);
    const prepareAgain = async () => {
      await app.post(`/submissions/${READY}/analyze`);
      await app.settle();
      return (await app.detail(READY)).summary.status;
    };
    expect(await prepareAgain()).toBe('awaiting_broker');
    // Settled another way, there is nothing left to wait for.
    await app.post(`/submissions/${READY}/issues/${encodeURIComponent('missing:sprinklers')}/accept`, { note: 'Seen on the survey photos.', analysisVersion: 2 });
    await app.settle();
    expect((await app.detail(READY)).summary.status).toBe('ready');
  });
});

describe('corrections and accepted items', () => {
  const correct = (app: TestWorkspace, value: string, changes = {}, as?: string) =>
    app.post<SubmissionResponse>(`/submissions/${READY}/facts/declared_tiv/correct`, { value, reason: 'The broker confirmed it by phone.', analysisVersion: 1, ...changes }, { as });

  it('create a new version and keep the original', async () => {
    const app = await TestWorkspace.create();
    const before = await app.detail(READY);
    const { body } = await correct(app, '$13.1M');
    expect(body.corrections).toMatchObject([{ factId: 'declared_tiv', previousDisplay: '$12,400,000', newValue: 13_100_000, newDisplay: '$13,100,000', by: 'priya.raman' }]);
    expect(body.latestRun).toMatchObject({ mode: 'auto', trigger: 'correction', triggerDetail: 'Declared total insured value corrected by Priya Raman.' });
    await app.settle();
    const after = await app.detail(READY);
    expect(after.analysis).toMatchObject({ version: 2, totals: { tiv: 13_100_000 } });
    expect(after.analysis!.facts[1]).toMatchObject({ status: 'corrected', value: 13_100_000 });
    expect((await app.get<AnalysisResponse>(`/submissions/${READY}/analysis/1`)).body.analysis).toEqual(before.analysis);
    const changes = (await app.get<ChangeSet>(`/submissions/${READY}/changes?from=1&to=2`)).body;
    expect(changes).toMatchObject({ fromVersion: 1, toVersion: 2 });
    expect(changes.values.find((value) => value.id === 'fact:declared_tiv')).toMatchObject({
      previous: '$12,400,000', updated: '$13,100,000', sourceOfChange: { kind: 'correction', by: 'Priya Raman' },
    });
  });

  it('are refused when they do not fit', async () => {
    const app = await TestWorkspace.create();
    expect((await correct(app, 'plenty')).body.error).toMatchObject({ code: 'invalid_request', fields: { value: 'Enter one amount, for example $4,200,000 or 4.2 million.' } });
    // A misplaced separator must never turn into another amount.
    for (const typo of ['12,40,000', '12.400.000', '$12.4M or $13M']) expect((await correct(app, typo)).body.error?.code, typo).toBe('invalid_request');
    expect((await correct(app, '12,400,000')).body.error?.message).toBe('Declared total insured value is already $12,400,000.');
    expect((await correct(app, '$13M', { analysisVersion: 4 })).body.error?.code).toBe('stale_analysis');
    expect((await correct(app, '$13M', { reason: 'typo' })).body.error?.fields).toEqual({ reason: 'Explain the correction in at least 8 characters.' });
    expect((await correct(app, '$13M', {}, 'elena.vasquez')).body.error?.code).toBe('forbidden');
    expect(app.rows('corrections')).toBe(0);
    await correct(app, '$13M');
    expect((await correct(app, '$14M')).body.error).toMatchObject({ code: 'conflict' });
  });

  describe('of the schedule and the loss runs', () => {
    function withRows(): SeedCase {
      const seed = seedCase({ id: READY, insured: 'Delmar Print Works LLC', status: 'ready', tiv: 12_400_000, action: 'quote_review' });
      const analysis = seed.analyses[0]!;
      const location: Partial<LocationRow> = {
        id: 'loc-1', number: 1, name: 'Toledo plant', building: 4_200_000, contents: 900_000, businessIncome: null, construction: 'Masonry', yearBuilt: 1998, roofYear: null, occupancy: 'Printing',
        sprinklers: 'partial', alarm: null, coastMiles: null, floodZone: 'X',
      };
      const claim: Partial<ClaimRow> = { id: 'claim-1', claimNumber: 'HM-2203', dateOfLoss: '2024-03-02', status: 'open', paid: 12_000, reserved: 30_000, incurred: 42_000 };
      return { ...seed, analyses: [{ ...analysis, locations: [location as LocationRow], losses: { ...analysis.losses, claims: [claim as ClaimRow] } }] };
    }
    const correctCell = (app: TestWorkspace, factId: string, value: string) =>
      app.post<SubmissionResponse>(`/submissions/${READY}/facts/${factId}/correct`, { value, reason: 'The broker confirmed it by phone.', analysisVersion: 1 });

    it.each<[string, string, string, FactValue, string]>([
      ['loc-1.building', '4.35 million', 'Building value, Toledo plant corrected from $4,200,000', 4_350_000, '$4,350,000'],
      ['loc-1.businessIncome', '$600,000', 'Business income, Toledo plant corrected from Not provided', 600_000, '$600,000'],
      ['loc-1.sprinklers', 'fully sprinklered', 'Sprinklers, Toledo plant corrected from Partly sprinklered', 'full', 'Fully sprinklered'],
      ['loc-1.roofYear', '2019', 'Roof year, Toledo plant corrected from Not provided', 2019, '2019'],
      ['loc-1.coastMiles', '3.5 miles', 'Distance to coast, Toledo plant corrected from Not provided', 3.5, '3.5 mi'],
      ['loc-1.floodZone', 'AE', 'Flood zone, Toledo plant corrected from X', 'AE', 'AE'],
      ['claim-1.status', 'Closed', 'Status, claim HM-2203 corrected from Open', 'closed', 'Closed'],
      ['claim-1.reserved', '0', 'Reserved, claim HM-2203 corrected from $30,000', 0, '$0'],
      ['claim-1.dateOfLoss', '03/12/2024', 'Date of loss, claim HM-2203 corrected from March 2, 2024', '2024-03-12', 'March 12, 2024'],
    ])('reach %s', async (factId, typed, summary, newValue, newDisplay) => {
      const app = await TestWorkspace.create({ cases: [withRows()] });
      const { body } = await correctCell(app, factId, typed);
      expect(body.corrections).toMatchObject([{ factId, newValue, newDisplay }]);
      expect((await app.events(READY)).find((event) => event.type === 'fact.corrected')!.summary).toBe(`${summary} to ${newDisplay}. The broker confirmed it by phone.`);
    });

    it('are refused when the text is another kind of value or the cell does not exist', async () => {
      const app = await TestWorkspace.create({ cases: [withRows()] });
      const answers = async (cells: Array<[string, string]>) => Promise.all(cells.map(async ([factId, value]) => (await correctCell(app, factId, value)).body.error?.code));
      expect(await answers([['loc-1.yearBuilt', '98'], ['loc-1.sprinklers', 'perhaps'], ['loc-1.coastMiles', 'near'], ['claim-1.status', 'settled'], ['claim-1.paid', '12,00']])).toEqual(Array(5).fill('invalid_request'));
      expect(await answers([['loc-1.computedTotal', '5'], ['loc-1.constructor', 'x'], ['claim-1.cause', 'Fire'], ['claim-9.paid', '5'], ['loc-1', '5']])).toEqual(Array(5).fill('not_found'));
      expect(app.rows('corrections')).toBe(0);
    });
  });

  it('settle an open item with a note', async () => {
    const app = await TestWorkspace.create();
    const accept = () => app.post<SubmissionResponse>(`/submissions/${DISCREPANT}/issues/${encodeURIComponent('conflict:tiv')}/accept`, { note: 'The schedule is newer.', analysisVersion: 1 });
    expect((await accept()).status).toBe(200);
    await app.settle();
    expect((await app.detail(DISCREPANT)).analysis).toMatchObject({ version: 2, trigger: 'issue_accepted', issues: [{ status: 'accepted', resolution: { byName: 'Priya Raman', note: 'The schedule is newer.' } }] });
    expect((await decide(app, DISCREPANT, 'daniel.okafor')).status).toBe(200);
  });
});

describe('the broker', () => {
  it('is asked once, answers, and the answer is prepared', async () => {
    const app = await TestWorkspace.create();
    const asked = (await approveRequest(app, INCOMPLETE)).body;
    expect(asked.summary).toMatchObject({ status: 'awaiting_broker' });
    expect(asked.summary.firstResponseAt).not.toBeNull();
    expect(asked.messages.at(-1)).toMatchObject({ direction: 'outbound', status: 'approved', approvedByName: 'Priya Raman', generatedBy: 'model', to: 'Dana Whitfield <dana@lakeshore.example>', simulated: true });
    expect((await approveRequest(app, INCOMPLETE)).body.error?.code).toBe('invalid_transition');

    const preview = (await app.get<BrokerReplyPreview>(`/submissions/${INCOMPLETE}/broker-reply`)).body;
    expect(preview).toMatchObject({ available: true, files: [{ filename: 'Loss runs.pdf' }] });
    const reply = () => app.call<SubmissionResponse>('POST', `/submissions/${INCOMPLETE}/broker-reply`, { form: upload('reply', { body: preview.body, includePrepared: true }) });
    const answered = (await reply()).body;
    expect(answered).toMatchObject({ replyAvailable: false, latestRun: { trigger: 'new_documents' } });
    expect(answered.documents.map((document) => [document.filename, document.source])).toEqual([['Application.pdf', 'original'], ['Reply from Dana Whitfield', 'broker_reply'], ['Loss runs.pdf', 'broker_reply']]);
    expect((await reply()).body.error?.code).toBe('conflict');

    await app.settle();
    expect(await app.detail(INCOMPLETE)).toMatchObject({ summary: { status: 'ready', suggestion: 'quote_review' }, analysis: { version: 2 }, tasks: [{ type: 'broker_followup', status: 'done' }] });
  });

  it('gets the text that a person edited', async () => {
    const app = await TestWorkspace.create();
    const letter = { subject: 'Two questions', body: 'Could you send the loss runs?' };
    const draft = (await app.call<SubmissionResponse>('PUT', `/submissions/${INCOMPLETE}/broker-draft`, { json: { ...letter, analysisVersion: 1, draftSavedAt: null } })).body;
    expect(draft.messages.at(-1)).toMatchObject({ status: 'draft', generatedBy: 'human', ...letter });
    const { body } = await approveRequest(app, INCOMPLETE);
    expect(body.messages.filter((message) => message.direction === 'outbound')).toMatchObject([{ status: 'approved', generatedBy: 'human', model: null, ...letter }]);
  });

  it('is never sent a letter that the sender has not seen in its latest form', async () => {
    const app = await TestWorkspace.create();
    const seen = await letterFor(app, INCOMPLETE);
    const save = (letter: object, as?: string) => app.call<SubmissionResponse>('PUT', `/submissions/${INCOMPLETE}/broker-draft`, { json: letter, ...(as ? { as } : {}) });
    const approve = (letter: object) => app.post<SubmissionResponse>(`/submissions/${INCOMPLETE}/broker-draft/approve`, letter);
    expect((await save({ ...seen, body: 'Only the loss runs, please.' }, 'daniel.okafor')).status).toBe(200);
    expect((await approve(seen)).body.error?.code).toBe('conflict');
    expect((await save({ ...seen, body: 'My own wording.' })).body.error?.code).toBe('conflict');
    const colleagues = await letterFor(app, INCOMPLETE);
    expect(colleagues.body).toBe('Only the loss runs, please.');
    // The next version may ask for other things.
    await app.post(`/submissions/${INCOMPLETE}/analyze`);
    await app.settle();
    expect((await approve(colleagues)).body.error?.code).toBe('stale_analysis');
    expect((await app.detail(INCOMPLETE)).messages.filter((message) => message.direction === 'outbound' && message.status === 'approved')).toEqual([]);
    expect((await approveRequest(app, INCOMPLETE)).status).toBe(200);
  });

  it('may answer twice with the same words', async () => {
    const app = await TestWorkspace.create();
    for (const version of [1, 2]) {
      await app.post(`/submissions/${READY}/broker-draft/approve`, { subject: 'One question', body: `Question ${version}?`, analysisVersion: version, draftSavedAt: null });
      expect((await app.call('POST', `/submissions/${READY}/broker-reply`, { form: upload('reply', { body: 'Yes.' }) })).status).toBe(200);
      await app.settle();
    }
    const replies = (await app.detail(READY)).documents.filter((document) => document.source === 'broker_reply');
    expect(replies.map((document) => document.filename)).toEqual(['Reply from Dana Whitfield', 'Reply from Dana Whitfield (2)']);
    expect(new Set(replies.map((document) => document.id)).size).toBe(2);
  });

  it('cannot reply before being asked', async () => {
    const app = await TestWorkspace.create();
    const { body } = await app.call<SubmissionResponse>('POST', `/submissions/${READY}/broker-reply`, { form: upload('reply', { body: 'Hello.' }) });
    expect(body.error?.code).toBe('invalid_transition');
  });
});

describe('new submissions', () => {
  const email = { fromName: 'Dana Whitfield', fromEmail: 'dana@lakeshore.example', company: 'Lakeshore Risk Partners', subject: 'New business', body: 'Please see attached.' };
  const receive = (app: TestWorkspace, files: Record<string, string>, analyze = 1) => app.call<CreateSubmissionResponse>('POST', `/submissions?analyze=${analyze}`, { form: upload('email', email, files) });

  it('keep the good files and say why others were left out', async () => {
    const app = await TestWorkspace.create();
    const { status, body } = await receive(app, { 'Application.pdf': 'application', 'copy.pdf': 'application', 'Loss runs.pdf': 'damaged', 'photo.png': 'pixels' });
    expect(status).toBe(201);
    expect(body.submission).toMatchObject({ id: 'SUB-10486', insured: 'Not yet identified', status: 'processing', origin: 'live', assistantId: 'priya.raman', attachmentCount: 1 });
    // Two business days later, across a weekend.
    expect(body.submission.receivedAt).toMatch(/^2027-01-14T23:00/);
    expect(body.submission.dueAt).toBe(body.submission.receivedAt.replace('01-14', '01-18'));
    expect(body.rejectedFiles).toEqual([
      { filename: 'copy.pdf', reason: 'The same file is already here as Application.pdf.' },
      { filename: 'Loss runs.pdf', reason: 'The file is damaged. Ask for a new copy.' },
      { filename: 'photo.png', reason: 'Pictures are not supported.' },
    ]);
    await app.settle();
    const detail = await app.detail('SUB-10486');
    expect(detail.summary).toMatchObject({ insured: 'Prairie Paper Goods Inc.', status: 'needs_info' });
    expect((await app.events('SUB-10486')).filter((event) => event.type === 'document.rejected')).toHaveLength(3);

    const [letter, application] = detail.documents;
    const file = (await app.get(`/documents/${application!.id}/file`)).response;
    expect(await file.text()).toBe('application');
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect((await app.get<DocumentResponse>(`/documents/${letter!.id}`)).body.parsed.text).toBe('New business\nPlease see attached.');
    expect((await app.get(`/documents/doc-${READY}-application/file`)).response.headers.get('location')).toBe(`/seed/files/${READY}/application.pdf`);
  });

  it('are refused as a whole when the email is incomplete', async () => {
    const app = await TestWorkspace.create();
    const { status, body } = await app.call<CreateSubmissionResponse>('POST', '/submissions', { form: upload('email', { ...email, fromEmail: 'dana', subject: ' ' }) });
    expect([status, body.error?.fields]).toEqual([400, { fromEmail: 'Enter a valid sender address.', subject: 'Enter a subject.' }]);
    expect(app.rows('submissions')).toBe(0);
  });

  it('get numbers of their own when they arrive together', async () => {
    const app = await TestWorkspace.create();
    const answers = await Promise.all([1, 2, 3, 4].map(() => receive(app, { 'Application.pdf': 'application' }, 0)));
    expect(answers.map(({ body }) => body.submission.id).toSorted()).toEqual(['SUB-10486', 'SUB-10487', 'SUB-10488', 'SUB-10489']);
    expect(app.rows('submissions')).toBe(4);
  });

  it('are stored under a name that is still readable text', async () => {
    const app = await TestWorkspace.create();
    // The limit of 120 characters falls between the two halves of the emoji.
    const { body } = await receive(app, { [`${'a'.repeat(115)}\u{1F600} schedule.pdf`]: 'application', '../../etc/passwd.pdf': 'other' }, 0);
    const names = (await app.detail(body.submission.id)).documents.map((document) => document.filename);
    expect(names).toEqual(['Email from Dana Whitfield', `${'a'.repeat(115)}.pdf`, 'passwd.pdf']);
  });

  it('are refused when the text is far longer than an email', async () => {
    const app = await TestWorkspace.create();
    const send = async (body: string) => (await app.call<CreateSubmissionResponse>('POST', '/submissions', { form: upload('email', { ...email, body }) })).body.error;
    expect(await send('x'.repeat(20_001))).toMatchObject({ fields: { body: 'Use at most 20,000 characters.' } });
    expect(await send('x'.repeat(300_000))).toMatchObject({ code: 'invalid_request', message: 'The text is too long to be saved. Shorten it and try again.' });
  });

  it('can be generated, and the generated broker answers too', async () => {
    const app = await TestWorkspace.create();
    const { id } = (await app.post<CreateSubmissionResponse>('/submissions/generate', { template: 'missing_losses' })).body.submission;
    await app.settle();
    await approveRequest(app, id);
    const preview = (await app.get<BrokerReplyPreview>(`/submissions/${id}/broker-reply`)).body;
    expect(await (await app.get(preview.files[0]!.url.replace('/api', ''))).response.text()).toBe('losses');
    await app.call('POST', `/submissions/${id}/broker-reply`, { form: upload('reply', { body: preview.body }) });
    await app.settle();
    expect((await app.detail(id)).summary.status).toBe('ready');
  });

  it('take further documents completely or not at all', async () => {
    const app = await TestWorkspace.create();
    const add = (files: Record<string, string>) => app.call<SubmissionResponse>('POST', `/submissions/${INCOMPLETE}/documents`, { form: upload('note', '', files) });
    expect(await add({ 'Loss runs.pdf': 'losses', 'Schedule.pdf': 'damaged' })).toMatchObject({ status: 415, body: { error: { code: 'unsupported_file', fields: { 'Schedule.pdf': 'The file is damaged. Ask for a new copy.' } } } });
    expect((await app.detail(INCOMPLETE)).documents).toHaveLength(1);
    expect((await add({ 'Loss runs.pdf': 'losses' })).body).toMatchObject({ summary: { status: 'processing', attachmentCount: 2 }, latestRun: { trigger: 'new_documents' } });
  });

  it('stay within what a submission and the workspace may store', async () => {
    const add = async (app: TestWorkspace, count: number, from = 0) => {
      const files = Object.fromEntries(Array.from({ length: count }, (_, n) => [`Report ${from + n}.pdf`, `report ${from + n}`]));
      const { body } = await app.call<SubmissionResponse>('POST', `/submissions/${INCOMPLETE}/documents`, { form: upload('note', '', files) });
      await app.settle();
      return body.error;
    };
    const app = await TestWorkspace.create();
    expect([await add(app, 10), await add(app, 10, 10)]).toEqual([undefined, undefined]);
    expect(await add(app, 5, 20)).toMatchObject({ code: 'invalid_request', message: 'A submission holds up to 25 files, and 21 are on this one already.' });
    expect(await add(app, 4, 20)).toBeUndefined();

    const heavy = seedCases().map((seed) => ({ ...seed, documents: seed.documents.map((document) => ({ ...document, bytes: 40 * 1024 * 1024 - 5 })) }));
    expect(await add(await TestWorkspace.create({ cases: heavy }), 1)).toMatchObject({ message: 'The files of a submission add up to 40.0 MB at most. Attach smaller ones.' });

    const full = await TestWorkspace.create();
    full.sql.run('INSERT INTO document_files (document_id, bytes) VALUES (?, zeroblob(?))', 'doc-large', 100 * 1024 * 1024 - 5);
    expect(await add(full, 1)).toMatchObject({ code: 'conflict', message: 'This demo workspace stores up to 100.0 MB of uploads. Reset it to start again.' });
  });
});

describe('everyday work', () => {
  it('is limited to what each role may do', async () => {
    const app = await TestWorkspace.create();
    const asCompliance = { as: 'elena.vasquez' };
    expect((await app.post(`/submissions/${READY}/analyze`, {}, asCompliance)).body.error).toMatchObject({ code: 'forbidden', message: 'Elena Vasquez (Compliance Officer) cannot start preparation or add documents. Switch to another person to do this.' });
    expect((await app.post(`/submissions/${READY}/assign`, { underwriterId: 'rachel.stein' }, asCompliance)).status).toBe(403);
    expect((await app.post(`/submissions/${READY}/notes`, { text: 'Checked.' }, asCompliance)).status).toBe(200);
    expect((await app.post('/guide/versions', {}, { as: 'daniel.okafor' })).status).toBe(403);
    expect((await app.get('/submissions', { as: 'rachel.stein' })).body.error?.code).toBe('forbidden');
  });

  it('assigns people by role, one or many submissions at a time', async () => {
    const app = await TestWorkspace.create();
    expect((await app.post(`/submissions/${READY}/assign`, { underwriterId: 'tom.alvarez' })).body.error?.code).toBe('invalid_request');
    expect((await app.post<SubmissionResponse>(`/submissions/${READY}/assign`, { underwriterId: 'rachel.stein' })).body.summary).toMatchObject({ underwriterId: 'rachel.stein', assistantId: 'priya.raman' });
    const bulk = (ids: string[]) => app.post<SubmissionsResponse>('/submissions/bulk', { ids, action: { type: 'assign', assistantId: 'grace.kim' } });
    expect((await bulk([READY, DECIDED])).body.error?.code).toBe('invalid_transition');
    expect((await app.detail(READY)).summary.assistantId).toBe('priya.raman');
    expect((await bulk([READY, LARGE])).body.submissions.filter((submission) => submission.assistantId === 'grace.kim')).toHaveLength(2);
  });

  it('passes open tasks on together with the submission', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor', { type: 'return_to_assistant', reason: 'Please check the roof age first.' });
    const assign = async (assistantId: string | null) => (await app.post<SubmissionResponse>(`/submissions/${READY}/assign`, { assistantId })).body.tasks;
    expect(await assign('grace.kim')).toMatchObject([{ type: 'returned', status: 'open', assigneeId: 'grace.kim' }]);
    expect((await app.events(READY))[0]).toMatchObject({ type: 'task.reassigned', summary: `Task passed to Grace Kim: Complete ${READY}.`, data: { from: 'priya.raman', assigneeId: 'grace.kim' } });
    expect(await assign(null)).toMatchObject([{ assigneeId: null, assigneeRole: 'assistant' }]);
  });

  it('records who simulated a failure, and only when something changed', async () => {
    const app = await TestWorkspace.create();
    const set = (controls: object) => app.post('/demo', controls, { as: 'daniel.okafor' });
    await set({ aiOutage: true });
    await set({ aiOutage: true, policyOutage: 'none' });
    await set({ policyOutage: 'next_request' });
    const changes = (await app.events()).filter((event) => event.type === 'demo.changed');
    expect(changes.map((event) => event.summary)).toEqual(['Daniel Okafor set the policy system to reject the next request.', 'Daniel Okafor switched on the simulated AI outage.']);
  });

  it('explains every step to the model that answers a question', async () => {
    const app = await TestWorkspace.create();
    for (const [version, value] of ['$13M', '$14M'].entries()) {
      await app.post(`/submissions/${READY}/facts/declared_tiv/correct`, { value, reason: 'The broker confirmed it by phone.', analysisVersion: version + 1 });
      await app.settle();
    }
    const answerQuestion = vi.spyOn(app.platform.modules.agents, 'answerQuestion');
    await app.post(`/submissions/${READY}/ask`, { question: 'What changed in the end?' });
    const { changeSummary } = answerQuestion.mock.calls[0]![0];
    expect(changeSummary).toMatch(/Version 2 compared with version 1\.[^]*\$12,400,000 became \$13,000,000[^]*Version 3 compared with version 2\.[^]*\$13,000,000 became \$14,000,000/);
  });

  it('answers questions and records that they were asked', async () => {
    const app = await TestWorkspace.create();
    expect((await app.post(`/submissions/${READY}/ask`, { question: 'Is it sprinklered?' })).body).toMatchObject({ answered: true, mode: 'live' });
    expect((await app.events(READY))[0]).toMatchObject({ type: 'question.answered', data: { question: 'Is it sprinklered?' } });
    expect((await app.post(`/submissions/${UNPREPARED}/ask`, { question: 'Is it sprinklered?' })).status).toBe(400);
  });

  it('hides internal errors behind a reference', async () => {
    const app = await TestWorkspace.create();
    app.platform.modules.synthetic.scenario = async () => { throw new Error('secret detail'); };
    const { status, body } = await app.post('/submissions/generate');
    expect([status, body.error?.code]).toEqual([500, 'internal']);
    expect(body.error?.message).toMatch(/Reference: err-[0-9a-f]{12}\.$/);
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain('secret detail');
  });
});

describe('the appetite guide', () => {
  const publish = (app: TestWorkspace, changes = {}) =>
    app.post<GuideResponse>('/guide/versions', { baseVersion: CURRENT_GUIDE.version, changeNote: 'Lower authority for property.', edits: [{ ruleId: 'PR-01', params: { limit: 15_000_000 } }], ...changes }, { as: 'elena.vasquez' });

  it('gets a new version with matching text, and the old one stays', async () => {
    const app = await TestWorkspace.create();
    const { body } = await publish(app);
    const rule = body.current.rules.find((candidate) => candidate.id === 'PR-01')!;
    expect(rule.check?.params).toEqual({ limit: 15_000_000 });
    expect(rule.text).toContain('$15 million');
    expect(body.versions).toHaveLength(3);
    expect(body.current.contentHash).toBe(hashOf(body.current.rules));
    expect(body.current.contentHash).not.toBe(body.versions[1]!.contentHash);
    expect((await app.events())[0]).toMatchObject({ type: 'guide.version_published', data: { replaces: CURRENT_GUIDE.version, rules: ['PR-01'] } });
    expect((await publish(app)).body.error?.code).toBe('conflict');
  });

  it('writes a new number the way the guide writes numbers', async () => {
    const app = await TestWorkspace.create();
    const { body } = await publish(app, { edits: [{ ruleId: 'PR-01', params: { limit: 9_375_000 } }, { ruleId: 'PR-07', params: { year: 1985 } }] });
    const textOf = (id: string) => body.current.rules.find((rule) => rule.id === id)!.text;
    expect(textOf('PR-01')).toContain('$9.375 million');
    expect(textOf('PR-07')).toContain('constructed before 1985,');
  });

  it('takes effect on the day it is at the office', async () => {
    const app = await TestWorkspace.create({ createdAt: '2027-01-15T02:00:00.000Z' });
    expect((await publish(app)).body.current).toMatchObject({ effectiveFrom: '2027-01-14', publishedAt: expect.stringMatching(/^2027-01-15T02/) });
  });

  it('is searched by keyword when no model is available', async () => {
    const app = await TestWorkspace.create();
    app.platform.modules.ai.open = async () => ({ embed: async () => { throw new ModelUnavailableError('outage', 'off'); } }) as unknown as ModelGateway;
    const { body } = await app.post<{ mode: string; hits: Array<{ ruleId: string }> }>('/guide/search', { query: 'sprinkler protection for large buildings' });
    expect(body.mode).toBe('keyword');
    expect(body.hits[0]?.ruleId).toBe('PR-06');
  });
});

describe('the policy system', () => {
  it('receives exactly what a person approved, once', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor');
    const { payload, idempotencyKey, state } = (await app.get<PolicyPreviewResponse>(`/submissions/${READY}/policy`)).body;
    expect(state.status).toBe('not_synced');
    const { version } = (await app.detail(READY)).summary;
    const send = (submissionVersion: number, key = idempotencyKey) => app.post<PolicySyncResponse>(`/submissions/${READY}/policy/sync`, { submissionVersion, confirmed: true }, { key });
    expect((await send(version - 1)).body.error?.code).toBe('conflict');
    expect((await send(version, 'a-key-for-other-content')).body.error?.code).toBe('conflict');
    const { body } = await send(version);
    expect(body).toMatchObject({ attempt: { outcome: 'success', request: { body: payload } }, state: { status: 'synced' }, detail: { policySync: { status: 'synced' } } });
    expect((await app.get<PolicyStatusResponse>('/policy')).body).toMatchObject({ connection: { status: 'connected' }, records: [{ submissionId: READY }], attempts: [{ outcome: 'success' }] });
  });

  it('is told the date of the decision at the office', async () => {
    const app = await TestWorkspace.create({ createdAt: '2027-01-15T02:00:00.000Z' });
    await decide(app, READY, 'daniel.okafor');
    expect((await app.get<PolicyPreviewResponse>(`/submissions/${READY}/policy`)).body.payload.UW_DCSN_DT).toBe('01/14/2027');
  });

  it('keeps a failed request and sends it again', async () => {
    const app = await TestWorkspace.create();
    await app.post('/demo', { policyOutage: 'all' });
    const { idempotencyKey } = (await app.get<PolicyPreviewResponse>(`/submissions/${READY}/policy`)).body;
    const failed = (await app.post<PolicySyncResponse>(`/submissions/${READY}/policy/sync`, { submissionVersion: 4, confirmed: true }, { key: idempotencyKey })).body;
    expect(failed).toMatchObject({ attempt: { outcome: 'failure' }, state: { status: 'failed' } });
    expect((await app.get('/policy/lookup?q=delmar')).body.error?.code).toBe('policy_system_unavailable');
    expect((await app.post<BootstrapResponse>('/demo', { policyOutage: 'none' })).body.demo).toEqual({ aiOutage: false, policyOutage: 'none' });
    expect((await app.post<PolicySyncResponse>(`/policy/retry/${READY}`)).body).toMatchObject({ attempt: { outcome: 'success', idempotencyKey }, state: { status: 'synced' } });
  });
});

describe('walkthrough', () => {
  it('follows what really happened on the submission', async () => {
    const app = await TestWorkspace.create();
    const done = async () => (await app.get<BootstrapResponse>('/bootstrap')).body.walkthrough.steps.filter((step) => step.done).map((step) => step.id);
    expect(await done()).toEqual([]);
    await app.detail(INCOMPLETE);
    await app.post('/walkthrough/issues');
    await app.post('/walkthrough/evidence');
    expect(await done()).toEqual(['open', 'issues', 'evidence']);
    await approveRequest(app, INCOMPLETE);
    await app.call('POST', `/submissions/${INCOMPLETE}/broker-reply`, { form: upload('reply', { body: 'The loss runs are attached.' }) });
    expect(await done()).toEqual(['open', 'issues', 'evidence', 'request', 'reply']);
    await app.settle();
    await app.post('/walkthrough/changes');
    await app.post('/persona', { personaId: 'daniel.okafor' });
    expect((await done()).at(-1)).toBe('underwriter');
    await decide(app, INCOMPLETE, 'daniel.okafor');
    await app.get(`/submissions/${INCOMPLETE}/audit.json`, { as: 'daniel.okafor' });
    expect(await done()).toHaveLength(10);
    expect((await app.post('/walkthrough/decision')).status).toBe(400);
  });
});

describe('exports and figures', () => {
  it('record who took what, with its fingerprint', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor');
    const paths = [`/submissions/${READY}/report.pdf`, `/submissions/${READY}/audit.json`, '/audit/events.csv', '/submissions.csv', '/decisions.csv'];
    for (const path of paths) {
      const { status, response } = await app.get(path, { as: 'elena.vasquez' });
      expect(status, path).toBe(200);
      const [event] = await app.events();
      expect(event, path).toMatchObject({ type: 'export.generated', actor: { id: 'elena.vasquez' }, data: { sha256: sha256(new Uint8Array(await response.arrayBuffer())) } });
    }
    const metrics = (await app.get<Metrics>('/metrics')).body;
    expect(metrics).toMatchObject({ history: { submissions: 6 }, live: { decisions: 1, runs: 0 } });
  });
});

describe('reset', () => {
  it('starts a new generation with its own chain', async () => {
    const app = await TestWorkspace.create();
    await app.post('/persona', { personaId: 'daniel.okafor' });
    await decide(app, READY, 'daniel.okafor');
    await app.post('/demo', { aiOutage: true }, { as: 'daniel.okafor' });
    const replacedChain = app.current.events.head();
    const { status, body } = await app.post<BootstrapResponse>('/workspace/reset', {}, { as: 'daniel.okafor' });
    expect(status).toBe(200);
    expect(body).toMatchObject({ persona: { id: 'priya.raman' }, demo: { aiOutage: false } });
    expect(app.sent.at(-1)).toEqual({ type: 'reset' });
    expect(await app.detail(READY)).toMatchObject({ summary: { status: 'ready', version: 4, touched: false }, decisions: [] });
    const live = (await app.events()).filter((event) => event.origin === 'live');
    expect(live).toMatchObject([{ type: 'workspace.reset', actor: { name: 'Daniel Okafor' }, data: { generation: 2, replacedChain } }]);
    expect(await app.verify()).toMatchObject({ ok: true, eventsChecked: 12 });
  });

  it('silences a run that was still under way', async () => {
    let finish = () => undefined as void;
    const app = await TestWorkspace.create({
      pipeline: async (input, deps) => {
        await new Promise<void>((resolve) => { finish = resolve; });
        return promptPipeline(input, deps);
      },
    });
    await app.post(`/submissions/${READY}/analyze`);
    const old = app.current;
    const working = app.settle();
    await app.post('/workspace/reset');
    finish();
    await working;
    expect(app.rows('runs')).toBe(0);
    expect((await app.detail(READY)).analysisVersions).toHaveLength(1);
    expect(() => old.state.update({ personaId: 'daniel.okafor' })).toThrow('The workspace was reset');
  });

  it('happens by itself when the seed was rebuilt', async () => {
    const app = await TestWorkspace.create();
    await decide(app, READY, 'daniel.okafor');
    const { json } = app.platform.assets;
    app.platform.assets.json = async <T>(path: string) => (path === '/seed/index.json' ? { ...(await json<SeedIndex>(path)), generatedAt: '2027-01-02T00:00:00.000Z' } : await json(path)) as T;
    app.current = (await openWorkspace(app.platform))!;
    expect(app.current.state.value.generation).toBe(2);
    expect(app.rows('decisions')).toBe(0);
  });
});
