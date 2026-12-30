/**
 * The real models in Node, through the same kind of binding that the app uses.
 *
 * Every answer is recorded, so a question that was asked before costs nothing
 * and needs no connection. Wrangler picks the account of its login. Set
 * CLOUDFLARE_ACCOUNT_ID when that login can reach more than one.
 */
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import type { AiBinding } from '../../src/worker/ai';
import type { InferenceStore } from '../../src/worker/contracts';
import { PROJECT_ROOT } from './node-platform';
import { openRecordings } from './recordings';

/** One line for every answer that was paid for. Only for this computer, so it is not a part of the project. */
const LEDGER = join(PROJECT_ROOT, '.cache/neurons.jsonl');

export interface NodeModels {
  ai: AiBinding;
  store: InferenceStore;
  /** Ends the connection, if one was needed. */
  close(): Promise<void>;
}

export async function openNodeModels(): Promise<NodeModels> {
  const recordings = await openRecordings();
  await mkdir(dirname(LEDGER), { recursive: true });
  let connection: ReturnType<typeof connect> | null = null;
  return {
    ai: { run: async (model, input) => (await (connection ??= connect())).ai.run(model, input) },
    store: {
      ...recordings,
      usage: async () => {
        const spent = await neuronsSpentToday();
        return { workspace: spent, global: spent };
      },
      addUsage: async (neurons) => {
        await recordings.addUsage(neurons);
        await appendFile(LEDGER, `${JSON.stringify({ at: new Date().toISOString(), neurons })}\n`);
      },
    },
    close: async () => {
      await (await connection)?.close();
    },
  };
}

/** What all scripts on this computer have used since midnight UTC, when the daily allowance starts again. */
export async function neuronsSpentToday(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const text = await readFile(LEDGER, 'utf8').catch(() => '');
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { at: string; neurons: number })
    .reduce((total, { at, neurons }) => (at.startsWith(today) ? total + neurons : total), 0);
}

/** A configuration with nothing but the models, so that no other resource of the account is touched. */
async function connect(): Promise<{ ai: AiBinding; close(): Promise<void> }> {
  const folder = await mkdtemp(join(tmpdir(), 'tarnfield-models-'));
  const configPath = join(folder, 'wrangler.json');
  await writeFile(configPath, JSON.stringify({ name: 'tarnfield-models', compatibility_date: '2026-12-01', ai: { binding: 'AI', remote: true } }));
  const { env, dispose } = await getPlatformProxy<{ AI: AiBinding }>({ configPath, persist: false });
  return {
    ai: env.AI,
    close: async () => {
      await dispose();
      await rm(folder, { recursive: true });
    },
  };
}
