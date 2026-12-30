/**
 * Runs the workspace code in Node, for building the seed and for the
 * evaluation: an in-memory database, files from disk and a clock that can be set.
 */
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { PolicyRecord } from '../../src/shared/domain';
import type { SeedIndex } from '../../src/shared/seed';
import type { AssetReader } from '../../src/worker/workspace/assets';
import type { PolicySystemPort } from '../../src/worker/workspace/policy';
import type { SqlRow, SqlStore } from '../../src/worker/workspace/sql';

export const PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const PUBLIC_DIR = join(PROJECT_ROOT, 'public');

/** The policy system is a Durable Object. Outside the Workers runtime its base class only has to exist. */
registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== 'cloudflare:workers') return next(specifier, context);
    return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true, format: 'module' };
  },
});

/** Set to a moment, it runs on from there at normal speed, so measured durations stay real. */
export class SettableClock {
  private moment = Date.now();
  private since = performance.now();

  readonly now = (): Date => new Date(this.moment + Math.round(performance.now() - this.since));

  set(moment: Date): void {
    this.moment = moment.getTime();
    this.since = performance.now();
  }

  /** Moves on to `moment`, or stays shortly after the last thing that happened when that was later. */
  advanceTo(moment: Date): void {
    const earliest = this.now().getTime() + 45_000;
    this.set(new Date(Math.max(moment.getTime(), earliest)));
  }
}

export function memoryDatabase(): SqlStore {
  const database = new DatabaseSync(':memory:');
  let depth = 0;
  return {
    query: <T extends SqlRow>(sql: string, ...params: Array<string | number | null | Uint8Array>) => database.prepare(sql).all(...params) as T[],
    run: (sql, ...params) => void database.prepare(sql).run(...params),
    transaction: (work) => {
      if (depth > 0) return work();
      depth += 1;
      database.exec('BEGIN');
      try {
        const result = work();
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      } finally {
        depth -= 1;
      }
    },
  };
}

/** Files under public/, with an index that is given instead of read. */
export function diskAssets(index: SeedIndex): AssetReader {
  const read = (path: string) => readFile(join(PUBLIC_DIR, decodeURIComponent(path)));
  return {
    json: async <T>(path: string) => (path === '/seed/index.json' ? structuredClone(index) : JSON.parse((await read(path)).toString('utf8'))) as T,
    bytes: async (path) => new Uint8Array(await read(path)),
  };
}

/** One policy system for everything that is simulated. Workspaces share it and cannot empty it. */
export async function policySystem(records: PolicyRecord[], now: () => Date): Promise<PolicySystemPort> {
  const { PolicyAdministration } = await import('../../src/worker/workspace/policy-system');
  const system = new PolicyAdministration(memoryDatabase(), { now });
  system.initialize(records);
  return {
    fetch: (url, init) => system.handle(new Request(url, init)),
    reset: async () => 0,
    failureMode: async () => system.failureMode(),
    setFailureMode: async (mode) => system.setFailureMode(mode),
  };
}
