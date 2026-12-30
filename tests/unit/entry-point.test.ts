/** What stands in front of a workspace and what all workspaces share: the entry point, stored model results and the daily limits. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../src/worker/env';
import type { SharedDatabase, UsageScopes } from '../../src/worker/workspace/shared-database';

vi.mock('cloudflare:workers', () => ({ DurableObject: Object }));
vi.spyOn(console, 'log').mockImplementation(() => undefined);

import { usageState } from '../../src/worker/ai/limits';
import worker from '../../src/worker/index';
import { sha256 } from '../../src/worker/workspace/canonical';
import { createInferenceStore } from '../../src/worker/workspace/inference-store';
import { WriteAllowance } from '../../src/worker/workspace/write-allowance';

const CREATED = '2027-01-14T23:00:00.000Z';

/** The D1 database with every migration applied. */
function sharedDatabase(): SharedDatabase {
  const database = new DatabaseSync(':memory:');
  const folder = join(import.meta.dirname, '../../migrations');
  for (const file of readdirSync(folder).toSorted()) database.exec(readFileSync(join(folder, file), 'utf8'));
  const prepare = (query: string, params: Array<string | number | null> = []): ReturnType<SharedDatabase['prepare']> => ({
    bind: (...values) => prepare(query, values as Array<string | number | null>),
    all: async <T>() => ({ results: database.prepare(query).all(...params) as T[] }),
    run: async () => database.prepare(query).run(...params),
  });
  return { prepare };
}

const visitor = (workspace: string, network: string | null = null): UsageScopes => ({ workspace, network: () => network });
const DAY_MS = 86_400_000;

describe('shared model results and usage', () => {
  const answer = { model: '@cf/test', output: { value: 'Delmar' }, inputTokens: 10, outputTokens: 2, neurons: 0.4, latencyMs: 81, computedAt: CREATED };

  it('are shared, while usage is counted per workspace, per network and in total', async () => {
    const database = sharedDatabase();
    const now = () => new Date(CREATED);
    const [mine, theirs, stranger] = [createInferenceStore(database, visitor('a', 'office'), now), createInferenceStore(database, visitor('b', 'office'), now), createInferenceStore(database, visitor('c', 'home'), now)];
    await mine.put('key', answer);
    expect(await theirs.get('key')).toEqual(answer);
    expect(await theirs.get('other')).toBeNull();
    await mine.addUsage(2);
    await mine.addUsage(1.5);
    await theirs.addUsage(4);
    await stranger.addUsage(1);
    expect(await mine.usage()).toEqual({ workspace: 3.5, network: 7.5, global: 8.5 });
    expect(await stranger.usage()).toEqual({ workspace: 1, network: 1, global: 8.5 });
    expect(await createInferenceStore(database, visitor('a', 'office'), () => new Date('2027-01-15T00:00:00.000Z')).usage()).toEqual({ workspace: 0, network: 0, global: 0 });
    // An alarm that wakes the object before any request does not know the network yet.
    expect(await createInferenceStore(database, visitor('a'), now).usage()).toEqual({ workspace: 3.5, network: 0, global: 8.5 });
  });

  it('are kept for 30 days, except those that belong to the synthetic history', async () => {
    const database = sharedDatabase();
    const storeOn = (day: number) => createInferenceStore(database, visitor('a'), () => new Date(Date.parse(CREATED) + day * DAY_MS));
    await storeOn(0).put('uploaded', answer);
    await storeOn(0).put('recorded', answer);
    await database.prepare("UPDATE inference_cache SET expires_at = NULL WHERE key = 'recorded'").run();
    await storeOn(29).removeExpired();
    expect(await storeOn(29).get('uploaded')).toEqual(answer);
    // Asking the same again live does not turn a recorded answer into a temporary one.
    await storeOn(29).put('recorded', { ...answer, neurons: 0.5 });
    await storeOn(31).removeExpired();
    expect(await storeOn(31).get('uploaded')).toBeNull();
    expect(await storeOn(90).get('recorded')).toMatchObject({ neurons: 0.5 });
  });

  it('leave no usage behind for longer than that either', async () => {
    const database = sharedDatabase();
    const on = (day: number) => () => new Date(Date.parse(CREATED) + day * DAY_MS);
    for (const day of [0, 29]) {
      await createInferenceStore(database, visitor('a', 'office'), on(day)).addUsage(3);
      const writes = new WriteAllowance(database, visitor('a', 'office'), on(day));
      writes.count(100);
      await writes.report();
    }
    await createInferenceStore(database, visitor('b'), on(31)).removeExpired();
    for (const ledger of ['ai_usage', 'write_usage']) {
      const { results } = await database.prepare(`SELECT DISTINCT day FROM ${ledger}`).all();
      expect(results, ledger).toEqual([{ day: '2027-02-12' }]);
    }
  });

  it('never stop the work when the database is down', async () => {
    const store = createInferenceStore({ prepare: () => { throw new Error('unreachable'); } }, visitor('a', 'office'));
    await store.put('key', answer);
    await store.addUsage(1);
    await store.removeExpired();
    expect(await store.get('key')).toBeNull();
    expect(await store.usage()).toEqual({ workspace: 0, network: 0, global: 0 });
  });

  it('count against the limit that is closest', () => {
    const limits = { workspace: 100, network: 200, global: 1_000 };
    const state = (workspace: number, network: number, global: number) => usageState({ workspace, network, global }, limits);
    expect([state(10, 10, 10), state(50, 50, 50), state(10, 110, 110), state(10, 10, 600)]).toEqual(['available', 'half_used', 'half_used', 'half_used']);
    expect([state(100, 0, 0), state(0, 200, 0), state(0, 0, 1_000)]).toEqual(['used_up', 'used_up', 'used_up']);
    expect(usageState({ workspace: 0, network: 5_000, global: 0 }, { workspace: 100, global: 1_000 })).toBe('available');
  });
});

describe('the daily writes', () => {
  const LIMITS = { workspace: 1_000, network: 1_500, global: 4_000 };
  const allowanceOf = (database: SharedDatabase, scopes: UsageScopes, now = () => new Date(CREATED)) => new WriteAllowance(database, scopes, now, LIMITS);
  const spend = async (allowance: WriteAllowance, rows: number) => {
    allowance.count(rows);
    await allowance.report();
  };
  const isLeft = (allowance: WriteAllowance) => allowance.assertLeft().then(() => 'yes', (error: Error) => error.message);

  it('are shared out between workspaces, networks and everyone', async () => {
    const database = sharedDatabase();
    const [first, second, other] = [allowanceOf(database, visitor('a', 'office')), allowanceOf(database, visitor('b', 'office')), allowanceOf(database, visitor('c', 'home'))];
    await spend(first, 999);
    expect(await isLeft(first)).toBe('yes');
    first.count(1);
    expect(await isLeft(first)).toMatch(/^This demo workspace has recorded as many changes/);
    await spend(second, 700);
    expect(await isLeft(second)).toMatch(/^Your network has recorded as many changes/);
    expect(await isLeft(other)).toBe('yes');
    for (const name of ['d', 'e', 'f']) await spend(allowanceOf(database, visitor(name, name)), 900);
    expect(await isLeft(allowanceOf(database, visitor('g', 'elsewhere')))).toMatch(/^Today's free allowance/);
  });

  it('count for a workspace that was only opened and changed once', async () => {
    const database = sharedDatabase();
    // Opening one and assigning every submission at once writes 41 and 114 rows.
    for (let visit = 0; visit < 10; visit += 1) {
      const allowance = allowanceOf(database, visitor(`workspace ${visit}`, 'office'));
      await spend(allowance, 41);
      await spend(allowance, 114);
    }
    expect(await isLeft(allowanceOf(database, visitor('next', 'office')))).toMatch(/^Your network has recorded as many changes/);
  });

  it('begin again at midnight UTC, and never stop the work when the ledger is down', async () => {
    const database = sharedDatabase();
    let now = new Date('2027-01-14T23:59:00.000Z');
    const allowance = allowanceOf(database, visitor('a', 'office'), () => now);
    await spend(allowance, 1_000);
    expect(await isLeft(allowance)).not.toBe('yes');
    now = new Date('2027-01-15T00:01:00.000Z');
    expect(await isLeft(allowance)).toBe('yes');
    const cutOff = allowanceOf({ prepare: () => { throw new Error('unreachable'); } }, visitor('a', 'office'));
    await spend(cutOff, 5_000);
    expect(await isLeft(cutOff)).toBe('yes');
  });

  it('are reported in batches, not with every change', async () => {
    const run = vi.fn();
    const shared = sharedDatabase();
    const allowance = allowanceOf({ prepare: (query) => { if (query.startsWith('INSERT')) run(); return shared.prepare(query); } }, visitor('a', 'office'));
    for (let change = 0; change < 10; change += 1) await spend(allowance, 15);
    expect(run).toHaveBeenCalledTimes(3);
  });
});

describe('the entry point', () => {
  const APP = 'https://tarnfield.test';
  const CHANGE = { method: 'POST', body: '{}', headers: { 'x-tarnfield-client': 'web' } };

  /** The Worker in front of a namespace that only remembers which workspaces exist. */
  function gateway({ requests = true, workspaces = true } = {}) {
    const existing = new Set<string>();
    const forwarded: Request[] = [];
    const keys: string[] = [];
    const limiter = (success: boolean) => ({ limit: async ({ key }: { key: string }) => { keys.push(key); return { success }; } });
    const env = {
      API_LIMITER: limiter(requests),
      NEW_WORKSPACE_LIMITER: limiter(workspaces),
      WORKSPACE: {
        idFromName: (name: string) => `object-${sha256(name)}`,
        get: (id: string) => ({
          fetch: async (request: Request) => {
            forwarded.push(request);
            if (request.headers.has('x-tarnfield-create')) existing.add(id);
            return existing.has(id) ? Response.json({}) : new Response(null, { status: 404, headers: { 'x-tarnfield-missing': '1' } });
          },
        }),
      },
    } as unknown as Env;
    const call = async (path: string, init: RequestInit = {}, origin = APP) => worker.fetch(new Request(`${origin}${path}`, init), env);
    return { call, existing, forwarded, keys };
  }
  const cookieFrom = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!;

  it('gives a new visitor a workspace and a key that scripts cannot read', async () => {
    const { call, forwarded } = gateway();
    const first = await call('/api/bootstrap');
    expect(first.headers.get('set-cookie')).toMatch(/^tarnfield_workspace=[0-9a-f]{32}; Max-Age=31536000; Path=\/api; HttpOnly; Secure; SameSite=None; Partitioned$/);
    expect(first.headers.get('cache-control')).toBe('no-store');
    const local = await call('/api/bootstrap', {}, 'http://localhost:5180');
    expect(local.headers.get('set-cookie')).toMatch(/; Path=\/api; HttpOnly; SameSite=Lax$/);
    const again = await call('/api/submissions', { headers: { cookie: cookieFrom(first) } });
    expect(again.status).toBe(200);
    expect(again.headers.has('set-cookie')).toBe(false);
    expect(forwarded.at(-1)!.headers.has('cookie')).toBe(false);
    const change = await call('/api/persona', { ...CHANGE, headers: { ...CHANGE.headers, 'content-length': '2', cookie: cookieFrom(first) } });
    expect(change.status).toBe(200);
  });

  it('opens a workspace for the first page only, whatever a request claims', async () => {
    const { call, existing } = gateway();
    const unknown = { cookie: `tarnfield_workspace=${'0'.repeat(32)}`, 'x-tarnfield-create': '1' };
    for (const headers of [{}, unknown]) {
      const answer = await call('/api/submissions', { headers });
      expect(answer.status).toBe(404);
      expect(await answer.json()).toMatchObject({ error: { code: 'not_found', message: expect.stringContaining('Reload the page') } });
      expect(answer.headers.has('set-cookie')).toBe(false);
    }
    expect(existing.size).toBe(0);
    const replaced = await call('/api/bootstrap', { headers: unknown });
    expect(replaced.status).toBe(200);
    expect(cookieFrom(replaced)).not.toBe(unknown.cookie);
    expect(existing.size).toBe(1);
  });

  it.each<[string, string, RequestInit, number]>([
    ['a change without the header of the app', '/api/persona', { ...CHANGE, headers: {} }, 403],
    ['a change from another site', '/api/persona', { ...CHANGE, headers: { ...CHANGE.headers, origin: 'https://other.test' } }, 403],
    ['a page of another site that reads', '/api/bootstrap', { headers: { 'sec-fetch-site': 'cross-site' } }, 403],
    ['too much text', '/api/persona', { ...CHANGE, headers: { ...CHANGE.headers, 'content-length': '300000' } }, 400],
    ['a body that does not say how large it is', '/api/persona', CHANGE, 400],
    ['too large an upload', '/api/submissions', { ...CHANGE, headers: { ...CHANGE.headers, 'content-type': 'multipart/form-data; boundary=x', 'content-length': '30000000' } }, 400],
  ])('refuses %s before it reaches a workspace', async (_, path, init, status) => {
    const { call, forwarded } = gateway();
    expect((await call(path, init)).status).toBe(status);
    expect(forwarded).toHaveLength(0);
  });

  it('limits requests by workspace and new workspaces by network, without keeping an address', async () => {
    const { call, forwarded, keys } = gateway();
    const from = (address: string) => call('/api/bootstrap', { headers: { 'cf-connecting-ip': address } });
    const [first] = await Promise.all([from('203.0.113.7'), from('203.0.113.7'), from('203.0.113.8'), from('2001:db8:1:2:aaaa::1'), from('2001:db8:1:2:bbbb::9')]);
    const [mine, same, other, home, sameHome] = keys;
    expect(same).toBe(mine);
    expect(other).not.toBe(mine);
    expect(sameHome).toBe(home);
    expect(keys.join()).not.toMatch(/203\.0|2001:db8/);
    const cookie = cookieFrom(first!);
    await call('/api/submissions', { headers: { cookie } });
    expect(keys.at(-1)).toBe(`object-${sha256(cookie.split('=')[1]!)}`);

    // The workspace learns the same value, so that it can count what the network uses. A visitor cannot choose it.
    await call('/api/submissions', { headers: { cookie, 'cf-connecting-ip': '203.0.113.7', 'x-tarnfield-network': 'mine' } });
    expect(forwarded.at(-1)!.headers.get('x-tarnfield-network')).toBe(mine);

    const full = await gateway({ workspaces: false }).call('/api/bootstrap');
    expect(full.status).toBe(429);
    expect(full.headers.has('set-cookie')).toBe(false);
    expect((await gateway({ requests: false }).call('/api/submissions', { headers: { cookie } })).status).toBe(429);
  });

  it('recognizes one home network, however its address is shortened', async () => {
    const { call, keys } = gateway();
    for (const address of ['2001:db8::1', '2001:db8:0:0:5::9', '2001:db8:0:0:1:2:3:4', '2001:db8:0:1::1', '2001:db8:1::1', '::1']) await call('/api/bootstrap', { headers: { 'cf-connecting-ip': address } });
    const [home, ...others] = keys;
    expect(others.map((key) => key === home)).toEqual([true, true, false, false, false]);
  });
});
