import type { Workspace } from './workspace/workspace';
import type { PolicySystem } from './workspace/policy-system';

export interface Env {
  ASSETS: Fetcher;
  AI: Ai;
  DB: D1Database;
  WORKSPACE: DurableObjectNamespace<Workspace>;
  POLICY_SYSTEM: DurableObjectNamespace<PolicySystem>;
  API_LIMITER: RateLimit;
  NEW_WORKSPACE_LIMITER: RateLimit;
  AI_DAILY_LIMIT_NEURONS: string;
  AI_NETWORK_LIMIT_NEURONS: string;
  AI_WORKSPACE_LIMIT_NEURONS: string;
  /** "workers-ai" calls real models. "replay" serves recorded real responses and is used by the test suite. */
  AI_MODE: string;
}
