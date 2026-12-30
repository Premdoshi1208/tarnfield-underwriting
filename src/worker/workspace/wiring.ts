/** Connects the services to the real sibling modules. */
import type { Env } from '../env';
import { createInferenceStore } from './inference-store';
import type { Modules } from './modules';
import type { UsageScopes } from './shared-database';

// Loaded on first use. Reading documents, writing PDF files and calling models takes a lot of code that most requests never need.
const agents = () => import('../agents');
const ai = () => import('../ai');
const documents = () => import('../documents');
const synthetic = () => import('../../synthetic');

/** `scopes` stand for the visitor in the usage ledger that all workspaces share. */
export function connectModules(env: Env, scopes: UsageScopes): Modules {
  const store = createInferenceStore(env.DB, scopes);
  const limits = { workspace: Number(env.AI_WORKSPACE_LIMIT_NEURONS), network: Number(env.AI_NETWORK_LIMIT_NEURONS), global: Number(env.AI_DAILY_LIMIT_NEURONS) };
  return {
    documents: {
      parseDocument: async (input) => (await documents()).parseDocument(input),
      parseEmail: async (message) => (await documents()).parseEmail(message),
    },
    agents: {
      runPipeline: async (input, deps) => (await agents()).runPipeline(input, deps),
      answerQuestion: async (input, deps) => (await agents()).answerQuestion(input, deps),
      searchGuide: async (query, guide, deps) => (await agents()).searchGuide(query, guide, deps),
    },
    ai: {
      open: async ({ mode, isOutage }) => (await ai()).createModelGateway({ ai: env.AI, provider: env.AI_MODE, mode, isOutage, store, limits }),
      usage: () => store.usage(),
      limits,
      forgetOldAnswers: () => store.removeExpired(),
    },
    synthetic: {
      scenario: async (template) => (await synthetic()).randomScenario(randomSeed(), template ?? undefined, today()),
      submission: async (scenario) => (await synthetic()).buildPackage(scenario),
      reply: async (scenario) => (await synthetic()).buildReply(scenario),
    },
    reporting: () => import('../reporting'),
  };
}

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const today = () => new Date().toISOString().slice(0, 10);
