/**
 * The sibling modules for scripts: the same code that the app runs, with the
 * models reached from Node and the recordings in place of the shared database.
 * `src/worker/workspace/wiring.ts` is the counterpart in the app.
 */
import type { ModelCallRecord } from '../../src/shared/domain';
import { answerQuestion, runPipeline, searchGuide } from '../../src/worker/agents';
import { createModelGateway, DECISION_MODEL, EMBEDDING_MODEL, EXTRACTION_MODEL, INSTRUCTION_MODEL } from '../../src/worker/ai';
import * as documents from '../../src/worker/documents';
import type { Modules } from '../../src/worker/workspace/modules';
import { openNodeModels } from './node-models';

/** Neurons a day for all scripts on this computer. The free allowance is 10,000. */
const DAILY_LIMIT = 9_500;

export interface NodeModules {
  modules: Modules;
  /** What this process has asked the models so far. */
  usage(): { live: number; reused: number; neurons: number };
  /** Which model answers which kind of question. */
  models: Record<string, string>;
  close(): Promise<void>;
}

/** With `isReplay` nothing is asked and nothing is paid: a question that was not recorded counts as an outage. */
export async function openNodeModules({ isReplay = false } = {}): Promise<NodeModules> {
  const { ai, store, close } = await openNodeModels();
  const limits = { workspace: DAILY_LIMIT, global: DAILY_LIMIT };
  const calls = { live: 0, reused: 0, neurons: 0 };
  const count = ({ mode, neurons }: ModelCallRecord) => {
    if (mode === 'live') calls.live += 1;
    else calls.reused += 1;
    calls.neurons += neurons;
  };
  const notHere = async (): Promise<never> => { throw new Error('Scripts build their submissions from scenarios.'); };
  return {
    modules: {
      documents: { parseDocument: documents.parseDocument, parseEmail: async (message) => documents.parseEmail(message) },
      agents: { runPipeline, answerQuestion, searchGuide },
      ai: {
        open: async ({ mode, isOutage }) => createModelGateway({ ai, ...(isReplay ? { provider: 'replay' } : {}), mode, isOutage, store, limits, onRecord: count }),
        usage: () => store.usage(),
        limits,
        forgetOldAnswers: async () => undefined,
      },
      synthetic: { scenario: notHere, submission: notHere, reply: notHere },
      reporting: () => import('../../src/worker/reporting'),
    },
    usage: () => ({ ...calls }),
    models: { decision: DECISION_MODEL, extraction: EXTRACTION_MODEL, instruction: INSTRUCTION_MODEL, embedding: EMBEDDING_MODEL },
    close,
  };
}
