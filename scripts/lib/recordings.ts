/**
 * Recorded answers of the real models, kept in data/inference-cache.
 *
 * They make a rebuild of the demo data free and let the browser tests run
 * without an account. There is one file for each model with one answer per
 * line, found by the hash of the model and its exact input. An answer that was
 * recorded again is added at the end, and the last one counts.
 */
import { appendFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CachedInference, InferenceStore } from '../../src/worker/contracts';
import { PROJECT_ROOT } from './node-platform';

const FOLDER = join(PROJECT_ROOT, 'data/inference-cache');

type Line = CachedInference & { key: string };

const fileFor = (model: string) => join(FOLDER, `${model.split('/').at(-1)!}.jsonl`);

export async function readRecordings(): Promise<Map<string, CachedInference>> {
  const names = await readdir(FOLDER).catch(() => [] as string[]);
  const texts = await Promise.all(names.filter((name) => name.endsWith('.jsonl')).map((name) => readFile(join(FOLDER, name), 'utf8')));
  const recordings = new Map<string, CachedInference>();
  for (const line of texts.flatMap((text) => text.split('\n'))) {
    if (line === '') continue;
    const { key, ...answer } = JSON.parse(line) as Line;
    recordings.set(key, answer);
  }
  return recordings;
}

/** Answers from the files, and new ones added to them. Several processes may record at the same time. */
export async function openRecordings(): Promise<InferenceStore> {
  await mkdir(FOLDER, { recursive: true });
  const recordings = await readRecordings();
  let used = 0;
  return {
    get: async (key) => recordings.get(key) ?? null,
    put: async (key, answer) => {
      recordings.set(key, answer);
      await appendFile(fileFor(answer.model), `${JSON.stringify({ key, ...answer } satisfies Line)}\n`);
    },
    // Counted for this process only. The limits that protect the free allowance are the ones in the deployed app.
    usage: async () => ({ workspace: used, global: used }),
    addUsage: async (neurons) => { used += neurons; },
  };
}
