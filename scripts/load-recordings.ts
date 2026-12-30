/**
 * Copies the recorded answers of the real models into the shared database.
 *
 *   tsx scripts/load-recordings.ts --local .wrangler/recorded   for the recorded preview
 *   tsx scripts/load-recordings.ts --remote                     for the deployed app
 *
 * With them, preparing a submission of the demo again costs nothing unless the
 * visitor asks for live calls.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { PROJECT_ROOT } from './lib/node-platform';
import { readRecordings } from './lib/recordings';

const DATABASE = 'tarnfield-underwriting';
/** D1 refuses longer statements. */
const MAX_STATEMENT = 95_000;

const { values: flags } = parseArgs({ options: { remote: { type: 'boolean', default: false }, local: { type: 'string' } } });
if (flags.remote === (flags.local !== undefined)) throw new Error('Say where to: --remote, or --local with a folder.');
const target = flags.remote ? ['--remote'] : ['--local', '--persist-to', flags.local!];

const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`;

const recordings = [...(await readRecordings())];
const rows = recordings.map(([key, { model, output, inputTokens, outputTokens, neurons, latencyMs, computedAt }]) =>
  `(${[quoted(key), quoted(model), quoted(JSON.stringify(output)), inputTokens, outputTokens, neurons, Math.round(latencyMs), quoted(computedAt)].join(', ')})`);

const statements: string[] = [];
let batch: string[] = [];
let size = 0;
const flush = () => {
  if (batch.length > 0) statements.push(`INSERT OR REPLACE INTO inference_cache (key, model, output, input_tokens, output_tokens, neurons, latency_ms, computed_at) VALUES\n${batch.join(',\n')};`);
  batch = [];
  size = 0;
};
let tooLong = 0;
for (const row of rows) {
  const length = Buffer.byteLength(row);
  if (length > MAX_STATEMENT) {
    tooLong += 1;
    continue;
  }
  if (size + length > MAX_STATEMENT) flush();
  batch.push(row);
  size += length;
}
flush();

const folder = await mkdtemp(join(tmpdir(), 'tarnfield-recordings-'));
try {
  const file = join(folder, 'recordings.sql');
  await writeFile(file, statements.join('\n'));
  const wrangler = (...args: string[]) => execFileSync('npx', ['wrangler', 'd1', ...args, ...target], { cwd: PROJECT_ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  wrangler('migrations', 'apply', DATABASE);
  if (statements.length > 0) wrangler('execute', DATABASE, '--yes', '--file', file);
  console.log(`${rows.length - tooLong} recorded answers loaded${tooLong > 0 ? `, ${tooLong} left out because they are too long for one statement` : ''}.`);
} finally {
  await rm(folder, { recursive: true });
}
