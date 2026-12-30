/** Requests to the embedding model. */
import type { ModelGateway } from '../contracts';
import { UnusableAnswer } from './errors';
import type { ModelCall } from './inference';
import { EMBEDDING_MODEL } from './models';

const TIMEOUT_MS = 12_000;
/** The model puts the most important numbers first. A third of them finds the same rules and takes a third of the space. */
const DIMENSIONS = 256;

type Vectors = { data?: Array<{ embedding?: unknown }> } | null;

const rowsOf = (output: unknown) => (output as Vectors)?.data ?? [];

/** The vector of a text does not depend on the texts next to it, so each one is stored by itself and found again in any combination. */
export function embeddingCall({ purpose, texts, dimensions = DIMENSIONS }: Parameters<ModelGateway['embed']>[0]): ModelCall<number[][]> {
  const shape = dimensions === DIMENSIONS ? { dimensions: DIMENSIONS } : {};
  return {
    model: EMBEDDING_MODEL,
    task: 'embed',
    purpose,
    timeoutMs: TIMEOUT_MS,
    input: { input: texts, ...shape },
    bundle: {
      inputs: texts.map((text) => ({ input: [text], ...shape })),
      split: (output) => rowsOf(output).map((row) => ({ data: [row] })),
      join: (outputs) => ({ data: outputs.flatMap(rowsOf) }),
    },
    read: (output) => {
      const vectors = rowsOf(output).map((row) => row.embedding);
      if (vectors.length !== texts.length || !vectors.every((vector) => Array.isArray(vector) && vector.length > 0)) throw new UnusableAnswer('A text has no vector.');
      return vectors as number[][];
    },
  };
}
