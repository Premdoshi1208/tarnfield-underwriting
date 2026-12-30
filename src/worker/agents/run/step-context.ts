/** What an agent works with. Everything it does with these is on record. */
import type { ModelGateway } from '../../contracts';
import type { ToolBox } from '../tools';
import type { StepLog } from './tracker';

export interface StepContext extends Pick<StepLog, 'attempt' | 'attemptExtra'> {
  models: ModelGateway;
  tools: ToolBox;
}
