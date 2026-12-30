/** Puts every model call of a run on record and keeps the run within its limits. */
import type { ModelCallRecord } from '../../../shared/domain';
import { ModelUnavailableError } from '../../ai';
import type { ModelGateway } from '../../contracts';
import { LIMITS } from './limits';

/** Shared by all steps of a run. */
export interface CallAllowance {
  left: number;
  /** The last failure, and how many there were since a model last answered. */
  unanswered: { count: number; last: ModelUnavailableError | null };
  /** Starts the work once fewer than the permitted number of calls are under way. */
  inTurn<T>(work: () => Promise<T>): Promise<T>;
}

export function createAllowance(calls: number = LIMITS.modelCalls, parallel: number = LIMITS.parallelCalls): CallAllowance {
  let active = 0;
  const waiting: Array<() => void> = [];
  return {
    left: calls,
    unanswered: { count: 0, last: null },
    inTurn: async (work) => {
      if (active >= parallel) await new Promise<void>((resolve) => waiting.push(resolve));
      else active += 1;
      try {
        return await work();
      } finally {
        const next = waiting.shift();
        if (next) next();
        else active -= 1;
      }
    },
  };
}

function assertWorthAsking({ left, unanswered: { count, last } }: CallAllowance): void {
  if (left <= 0) throw new ModelUnavailableError('budget', 'This run has reached its limit for model calls.');
  if (last && count >= LIMITS.unansweredCalls) throw new ModelUnavailableError(last.reason, `The last ${count} requests got no answer, so this run no longer asks.`);
}

/** An answer that cannot be used says something about the question. Only these say that the service is in trouble. */
const isServiceTrouble = ({ reason }: ModelUnavailableError): boolean => reason === 'timeout' || reason === 'error';

export function meterModels(models: ModelGateway, allowance: CallAllowance, record: (call: ModelCallRecord) => Promise<void>): ModelGateway {
  const metered = <Input, Reply extends { record: ModelCallRecord }>(call: (input: Input) => Promise<Reply>) => (input: Input): Promise<Reply> => allowance.inTurn(async () => {
    assertWorthAsking(allowance);
    allowance.left -= 1;
    try {
      const reply = await call(input);
      allowance.unanswered = { count: 0, last: null };
      await record(reply.record);
      return reply;
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
      if (isServiceTrouble(error)) allowance.unanswered = { count: allowance.unanswered.count + 1, last: error };
      if (error.record) await record(error.record);
      throw error;
    }
  });
  return { decide: metered(models.decide), extract: metered(models.extract), generate: metered(models.generate), embed: metered(models.embed) };
}
