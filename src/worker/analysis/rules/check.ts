/** Shapes and helpers shared by the guide checks. */
import type { FactKey, GuideRule, Issue, RuleOutcome, SourceRef } from '../../../shared/domain';
import { formatMoney } from '../../../shared/format';
import type { CaseFile } from '../../contracts';
import { knownFigure } from '../amounts';
import { compareStatedValue, competingValues } from '../competing-values';
import { factOf } from '../facts';
import { numberParam } from '../guide-params';

export interface CheckInput {
  rule: GuideRule;
  file: CaseFile;
  /** What `detectIssues` returned for the same file. */
  issues: Issue[];
}

export interface CheckResult {
  outcome: RuleOutcome;
  /** One or two sentences with the figures that were compared. */
  explanation: string;
  inputs?: Record<string, string>;
  evidence?: ReadonlyArray<SourceRef | null | undefined>;
  factIds?: ReadonlyArray<string | null | undefined>;
}

export type Check = (input: CheckInput) => CheckResult;

export const undetermined = (explanation: string, rest: Omit<CheckResult, 'outcome' | 'explanation'> = {}): CheckResult => ({ outcome: 'undetermined', explanation, ...rest });

export const NO_SCHEDULE = 'There is no schedule of values, so the locations cannot be checked.';

/** Reads the numbers a check needs from the guide. The rule cannot be settled when one of them is missing. */
export function withNumbers<Name extends string>(names: readonly Name[], check: (params: Record<Name, number>, input: CheckInput) => CheckResult): Check {
  return (input) => {
    const entries = names.map((name) => [name, numberParam(input.rule, name)] as const);
    const missing = entries.filter(([, value]) => value === null).map(([name]) => name);
    if (missing.length > 0) return undetermined(`The guide gives no usable value for ${missing.join(' and ')} in this rule.`);
    return check(Object.fromEntries(entries) as Record<Name, number>, input);
  };
}

/** Cents are shown when there are any, so an amount just above a limit never reads as equal to it. */
export function money(amount: number): string {
  if (Number.isInteger(amount)) return formatMoney(amount);
  const cents = Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${amount < 0 ? '-' : ''}$${cents}`;
}

/** An amount in the inputs of a finding, where a missing one is listed as such. */
export const amountInput = (amount: number | null): string => (amount === null ? 'Not provided' : money(amount));

export interface StatedNumber {
  factId: string | null;
  sources: SourceRef[];
  /** The value in use. Null when no document states one. */
  value: number | null;
  /** The value in use followed by other values the documents still give for it. */
  all: number[];
  display: string;
}

/** A numeric fact with every figure the documents give for it, so a check can tell when they lead to different answers. */
export function statedNumber(file: CaseFile, key: FactKey, read: (value: unknown) => number | null = (value) => (typeof value === 'number' ? knownFigure(value) : null)): StatedNumber {
  const fact = factOf(file, key);
  const value = read(fact?.value ?? null);
  const others = fact === null || value === null ? [] : competingValues(file, [], fact, (alternate) => compareStatedValue(fact, alternate.value)).map((alternate) => read(alternate.value));
  return {
    factId: fact?.id ?? null,
    sources: fact?.sources ?? [],
    value,
    all: value === null ? [] : [value, ...others.filter((other): other is number => other !== null)],
    display: fact?.display ?? 'Not provided',
  };
}
