/** One error type for every way in which a model can fail to answer. */
import type { ModelCallRecord } from '../../shared/domain';
import type { ModelFailureReason } from '../contracts';

export class ModelUnavailableError extends Error {
  override name = 'ModelUnavailableError';

  constructor(
    readonly reason: ModelFailureReason,
    message: string,
    /** The failed call, so that a run can list it next to the ones that worked. */
    readonly record: ModelCallRecord | null = null,
  ) {
    super(message);
  }
}

/** The answer arrived but cannot be used. */
export class UnusableAnswer extends Error {
  override name = 'UnusableAnswer';
}

export class CallTimeout extends Error {
  override name = 'CallTimeout';

  constructor(ms: number) {
    super(`No answer within ${Math.round(ms / 1000)} seconds.`);
  }
}

export interface Failure {
  reason: ModelFailureReason;
  message: string;
  /** Worth trying again with the same input. */
  isTransient: boolean;
}

/** Workers AI puts its own error code in front of the message, for example "3040: Capacity temporarily exceeded". */
const codeOf = (message: string): number | null => {
  const match = /(?:^|\D)([3-9]\d{3}):/.exec(message);
  return match ? Number(match[1]) : null;
};

const ALLOWANCE_USED_UP = new Set([3036, 4006]);
/** Unknown or withdrawn models, invalid input and missing rights. The same request would fail again. */
const PERMANENT = new Set([3003, 3006, 3023, 3039, 3041, 3042, 5004, 5005, 5006, 5007, 5016, 5018, 5019]);

export function classifyFailure(error: unknown): Failure {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof ModelUnavailableError) return { reason: error.reason, message, isTransient: false };
  if (error instanceof UnusableAnswer) return { reason: 'invalid_output', message, isTransient: false };
  // By then a second call has not been answered either, and somebody is waiting.
  if (error instanceof CallTimeout) return { reason: 'timeout', message, isTransient: false };
  const code = codeOf(message);
  if ((code !== null && ALLOWANCE_USED_UP.has(code)) || /daily free allocation/i.test(message)) return { reason: 'budget', message, isTransient: false };
  return { reason: 'error', message, isTransient: code === null || !PERMANENT.has(code) };
}
