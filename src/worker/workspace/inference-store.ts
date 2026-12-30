/**
 * Model responses and daily usage, shared by all workspaces through D1.
 *
 * Responses are stored under a hash of the model and its exact input, and usage
 * under hashes of the workspace and its network. Nothing says who asked, but a
 * response can quote an uploaded document, so both are kept for 30 days only.
 * A database problem never stops a run: a failed read counts as a miss and a
 * failed write is logged.
 */
import type { CachedInference, InferenceStore } from '../contracts';
import { attemptWith, dayOf, GLOBAL_SCOPE, type SharedDatabase, type UsageScopes } from './shared-database';

const KEPT_FOR_MS = 30 * 86_400_000;
const BATCH_SIZE = 80;

interface CacheRow {
  key?: string;
  model: string;
  output: string;
  input_tokens: number;
  output_tokens: number;
  neurons: number;
  latency_ms: number;
  computed_at: string;
}

export interface SharedInferenceStore extends InferenceStore {
  /** Deletes responses and usage that have been kept for 30 days. */
  removeExpired(): Promise<void>;
}

export function createInferenceStore(database: SharedDatabase, scopes: UsageScopes, now: () => Date = () => new Date()): SharedInferenceStore {
  const attempt = attemptWith('inference_store_failed');

  return {
    get: (key) => attempt('get', async () => {
      const { results: [row] } = await database
        .prepare('SELECT model, output, input_tokens, output_tokens, neurons, latency_ms, computed_at FROM inference_cache WHERE key = ?')
        .bind(key)
        .all<CacheRow>();
      return row ? fromRow(row) : null;
    }, null),

    getMany: (keys) => attempt('getMany', async () => {
      const unique = [...new Set(keys)];
      const found = new Map<string, CachedInference>();
      for (let start = 0; start < unique.length; start += BATCH_SIZE) {
        const chunk = unique.slice(start, start + BATCH_SIZE);
        const { results } = await database
          .prepare(`SELECT key, model, output, input_tokens, output_tokens, neurons, latency_ms, computed_at FROM inference_cache WHERE key IN (${chunk.map(() => '?').join(', ')})`)
          .bind(...chunk)
          .all<CacheRow & { key: string }>();
        for (const row of results) found.set(row.key, fromRow(row));
      }
      return found;
    }, new Map<string, CachedInference>()),

    // The newest response wins, so that a rerun with live calls is what later runs reuse. One without a date belongs to the synthetic history and keeps none.
    put: (key, value) => attempt('put', async () => {
      const expiresAt = new Date(now().getTime() + KEPT_FOR_MS).toISOString();
      await database
        .prepare(
          `INSERT INTO inference_cache (key, model, output, input_tokens, output_tokens, neurons, latency_ms, computed_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET output = excluded.output, input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
             neurons = excluded.neurons, latency_ms = excluded.latency_ms, computed_at = excluded.computed_at,
             expires_at = CASE WHEN inference_cache.expires_at IS NULL THEN NULL ELSE excluded.expires_at END`,
        )
        .bind(key, value.model, JSON.stringify(value.output), value.inputTokens, value.outputTokens, value.neurons, Math.round(value.latencyMs), value.computedAt, expiresAt)
        .run();
    }, undefined),

    removeExpired: () => attempt('removeExpired', async () => {
      const oldestDay = dayOf(new Date(now().getTime() - KEPT_FOR_MS));
      await database.prepare('DELETE FROM inference_cache WHERE expires_at < ?').bind(now().toISOString()).run();
      for (const ledger of ['ai_usage', 'write_usage']) await database.prepare(`DELETE FROM ${ledger} WHERE day < ?`).bind(oldestDay).run();
    }, undefined),

    usage: () => attempt('usage', async () => {
      const { results } = await database
        .prepare('SELECT scope, neurons FROM ai_usage WHERE day = ? AND scope IN (?, ?, ?)')
        .bind(dayOf(now()), GLOBAL_SCOPE, scopes.workspace, scopes.network())
        .all<{ scope: string; neurons: number }>();
      const of = (scope: string | null) => results.find((row) => row.scope === scope)?.neurons ?? 0;
      return { workspace: of(scopes.workspace), network: of(scopes.network()), global: of(GLOBAL_SCOPE) };
    }, { workspace: 0, network: 0, global: 0 }),

    addUsage: (neurons) => attempt('addUsage', async () => {
      const used = [GLOBAL_SCOPE, scopes.workspace, scopes.network()].filter((scope) => scope !== null);
      await database
        .prepare(
          `INSERT INTO ai_usage (day, scope, neurons, calls) VALUES ${used.map(() => '(?, ?, ?, 1)').join(', ')}
           ON CONFLICT (day, scope) DO UPDATE SET neurons = neurons + excluded.neurons, calls = calls + 1`,
        )
        .bind(...used.flatMap((scope) => [dayOf(now()), scope, neurons]))
        .run();
    }, undefined),
  };
}

const fromRow = (row: CacheRow): CachedInference => ({
  model: row.model,
  output: JSON.parse(row.output) as unknown,
  inputTokens: row.input_tokens,
  outputTokens: row.output_tokens,
  neurons: row.neurons,
  latencyMs: row.latency_ms,
  computedAt: row.computed_at,
});
