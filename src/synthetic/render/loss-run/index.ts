import type { ScenarioLossRun } from '../../types';
import { renderCompact } from './compact';
import type { LossRunReport } from './content';
import { renderLedger } from './ledger';
import { renderStatement } from './statement';

const LAYOUTS: Record<ScenarioLossRun['layout'], (report: LossRunReport) => Promise<Uint8Array>> = {
  ledger: renderLedger,
  statement: renderStatement,
  compact: renderCompact,
};

export function renderLossRun(insured: string, lossRun: ScenarioLossRun): Promise<Uint8Array> {
  return LAYOUTS[lossRun.layout]({ insured, lossRun });
}
