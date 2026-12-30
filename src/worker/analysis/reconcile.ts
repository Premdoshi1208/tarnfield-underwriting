/** Compares what the application declares with what the schedule adds up to, and explains the difference. */
import type { ExposureTotals, GuideRule, GuideVersion, LocationRow } from '../../shared/domain';
import { addMoney } from './amounts';
import { locationName, locationValue } from './exposure';
import { numberParam } from './guide-params';
import { groupPremises } from './premises';
import { joinNames } from './text';

export interface TivComparison {
  declared: number;
  schedule: number;
  /** Schedule minus application. Positive when the application is lower. */
  difference: number;
  /** Size of the difference as a percentage of the schedule sum. */
  percent: number;
}

/** Null when either total is unknown, because there is nothing to compare. */
export function compareTiv(totals: ExposureTotals): TivComparison | null {
  const { declaredTiv: declared, scheduleTiv: schedule } = totals;
  if (declared === null || schedule === null) return null;
  const difference = addMoney([schedule, -declared]);
  return { declared, schedule, difference, percent: (Math.abs(difference) / schedule) * 100 };
}

/** A difference of exactly the tolerance is accepted. Compared in cents, so percentages do not introduce rounding. */
export function exceedsTolerance({ difference, schedule }: TivComparison, tolerancePercent: number): boolean {
  return Math.round(Math.abs(difference) * 100) > Math.round(schedule * tolerancePercent);
}

const EXPLANATION_TOLERANCE = 1_000;
const matches = (value: number, difference: number): boolean => Math.abs(value - Math.abs(difference)) <= EXPLANATION_TOLERANCE;

export interface DifferenceExplanation {
  /** What on the schedule equals the difference, e.g. "the value of Turlock cold annex" or "the business income total". */
  subject: string;
  value: number;
  /** True when more than one combination fits, so the subject lists alternatives. */
  ambiguous: boolean;
}

/** Finds the location, pair of locations or value column that accounts for a difference to within $1,000. */
export function explainDifference(locations: LocationRow[], totals: ExposureTotals, difference: number): DifferenceExplanation | null {
  const valued = locations.flatMap((location) => {
    const value = locationValue(location);
    return value === null ? [] : [{ location, value }];
  });

  const single = valued.filter((entry) => matches(entry.value, difference));
  if (single.length > 0) {
    return { subject: `the value of ${single.map((entry) => locationName(entry.location)).join(' or ')}`, value: single[0]!.value, ambiguous: single.length > 1 };
  }

  const pairs = valued
    .flatMap((a, i) => valued.slice(i + 1).map((b) => ({ names: joinNames([locationName(a.location), locationName(b.location)]), value: addMoney([a.value, b.value]) })))
    .filter((pair) => matches(pair.value, difference));
  if (pairs.length > 0) {
    const names = pairs.slice(0, 2).map((pair) => pair.names).join(', or of ');
    return { subject: `the combined value of ${names}${pairs.length > 2 ? ', or of another pair' : ''}`, value: pairs[0]!.value, ambiguous: pairs.length > 1 };
  }

  const columns: Array<[string, number | null]> = [['business income', totals.businessIncome], ['contents', totals.contents], ['building', totals.building]];
  const column = columns.find(([, value]) => value !== null && matches(value, difference));
  return column ? { subject: `the ${column[0]} total on the schedule`, value: column[1]!, ambiguous: false } : null;
}

/** Total insured value limits that one figure is above and the other is not. The answer then changes who may decide. */
export function limitsBetween(guide: GuideVersion, a: number, b: number): Array<{ rule: GuideRule; limit: number }> {
  return guide.rules.flatMap((rule) => {
    const limit = rule.check?.id === 'tiv_over' ? numberParam(rule, 'limit') : null;
    return limit !== null && (a > limit) !== (b > limit) ? [{ rule, limit }] : [];
  });
}

/** Two rows at one address are two buildings at one location, and brokers count them either way. */
export function countsAsLocations(locations: LocationRow[]): { rows: number; addresses: number } {
  return { rows: locations.length, addresses: groupPremises(locations).length };
}

/** "$8,640,000" typed as "$6,840,000": the same digits with two of them exchanged. */
export function hasSwappedDigits(a: number, b: number): boolean {
  const [left, right] = [String(Math.round(a)), String(Math.round(b))];
  if (left.length !== right.length) return false;
  const changed = [...left].flatMap((digit, index) => (digit === right[index] ? [] : [index]));
  const [first, second] = changed;
  return changed.length === 2 && left[first!] === right[second!] && left[second!] === right[first!];
}
