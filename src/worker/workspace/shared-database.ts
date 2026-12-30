/** What the two services that use the shared D1 database have in common. */
import { errorCode, logEvent } from './log';

/** The part of D1 used here. */
interface Statement {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface SharedDatabase {
  prepare(query: string): Statement;
}

export const GLOBAL_SCOPE = 'global';

/** Who a daily limit applies to, besides everyone. Both are hashes. */
export interface UsageScopes {
  workspace: string;
  /** Changes every day and stays unknown until a request has named it. */
  network: () => string | null;
}

/** Daily limits end at midnight UTC, like the free allowances they protect. */
export const dayOf = (now: Date): string => now.toISOString().slice(0, 10);

/** The app has to work when the shared database does not, so a failure is logged and answered with `otherwise`. */
export const attemptWith = (event: string) => async <T>(operation: string, work: () => Promise<T>, otherwise: T): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    logEvent(event, { operation, code: errorCode(error) });
    return otherwise;
  }
};
