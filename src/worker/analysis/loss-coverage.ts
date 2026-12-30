/** Which part of the look-back the loss runs speak for, and which part they leave out. */
import type { LossPeriod, LossStats } from '../../shared/domain';
import { daysBetween } from '../../shared/format';
import { addYears, earlier, latestDay, later, monthLabel, toDay } from './calendar';

export const LOOKBACK_YEARS = 5;

/** Uncovered time up to and including this long is not reported. */
const GAP_TOLERANCE_DAYS = 60;

/** Half the tolerance, so a reported gap costs at least one policy year even when it falls across two. */
const YEAR_TOLERANCE_DAYS = GAP_TOLERANCE_DAYS / 2;

/** Policies run for a year, so a valuation older than this cannot speak for the policy in force when the submission arrived. */
const EXPIRED_VALUATION_DAYS = 365;

export interface LookbackDates {
  effectiveDate: string | null;
  /** Used when no effective date is known. */
  receivedAt: string;
  /** Year the business was established. Time before it existed is not a gap. */
  establishedYear?: number | null;
}

/** The look-back runs from `from` up to `to`, the requested effective date. */
export interface Lookback { from: string; to: string }

export function lookback({ effectiveDate, receivedAt }: LookbackDates, years = LOOKBACK_YEARS): Lookback {
  const to = toDay(effectiveDate) ?? receivedAt.slice(0, 10);
  return { from: addYears(to, -years), to };
}

export interface LossCoverage {
  lookback: Lookback;
  years: number;
  /** Policy years, counted back from the effective date, with loss experience and no large part of a reported gap. */
  yearsCovered: number;
  /** Policy years in the look-back during which the business existed. */
  yearsExpected: number;
  gaps: LossStats['gaps'];
  /** Loss experience after this day cannot have been reported yet, so it is never a gap. */
  knownUntil: string;
  latestValuation: string | null;
  /** Loss runs whose policy period could not be read. They are not counted as coverage. */
  unreadable: LossPeriod[];
}

interface Span { from: string; to: string }

/** Days shared by two spans. */
const sharedDays = (a: Span, b: Span): number => Math.max(0, daysBetween(later(a.from, b.from), earlier(a.to, b.to)));

/** The span a loss run speaks for. Null when its policy period is missing or runs backwards. */
function coveredSpan(period: LossPeriod, received: string): Span | null {
  const valued = toDay(period.valuationDate);
  const from = toDay(period.from);
  let to = toDay(period.to) ?? valued;
  if (from === null || to === null) return null;
  // An old report on a policy that was still running says nothing about the rest of that policy.
  if (valued !== null && valued < to && daysBetween(valued, received) > EXPIRED_VALUATION_DAYS) to = valued;
  return from < to ? { from, to } : null;
}

/** Stretches of the window that no span covers, longest tolerated stretch excluded. Overlapping spans are merged by the sweep. */
function uncovered(spans: Span[], window: Span): Span[] {
  const gaps: Span[] = [];
  let reached = window.from;
  for (const span of [...spans].sort((a, b) => a.from.localeCompare(b.from))) {
    if (span.from > reached) gaps.push({ from: reached, to: earlier(span.from, window.to) });
    reached = later(reached, span.to);
    if (reached >= window.to) break;
  }
  if (reached < window.to) gaps.push({ from: reached, to: window.to });
  return gaps.filter((gap) => daysBetween(gap.from, gap.to) > GAP_TOLERANCE_DAYS);
}

export function lossCoverage(periods: LossPeriod[], dates: LookbackDates, years = LOOKBACK_YEARS): LossCoverage {
  const window = lookback(dates, years);
  const received = dates.receivedAt.slice(0, 10);
  const latestValuation = latestDay(periods.map((period) => toDay(period.valuationDate)));

  const valuationExpired = latestValuation === null || daysBetween(latestValuation, received) > EXPIRED_VALUATION_DAYS;
  const knownUntil = earlier(window.to, valuationExpired ? received : latestValuation);

  // Only the year is known, so the business may have started on its last day.
  const established = dates.establishedYear ? `${dates.establishedYear}-12-31` : window.from;
  const from = later(window.from, established);

  const readable = periods.flatMap((period) => coveredSpan(period, received) ?? []);
  const gaps = from < knownUntil ? uncovered(readable, { from, to: knownUntil }) : [];

  const policyYears = Array.from({ length: years }, (_, index) => ({ from: addYears(window.to, -index - 1), to: addYears(window.to, -index) }));
  const existing = policyYears.filter((year) => year.to > from);
  const covered = existing.filter((year) => {
    const known = { from: year.from, to: earlier(year.to, knownUntil) };
    const gapDays = gaps.reduce((days, gap) => days + sharedDays(gap, known), 0);
    return gapDays <= YEAR_TOLERANCE_DAYS && readable.some((span) => sharedDays(span, known) > 0);
  });

  return {
    lookback: window,
    years,
    yearsCovered: covered.length,
    yearsExpected: existing.length,
    gaps: gaps.map((gap) => ({ ...gap, label: `${monthLabel(gap.from)} to ${monthLabel(gap.to)}` })),
    knownUntil,
    latestValuation,
    unreadable: periods.filter((period) => coveredSpan(period, received) === null),
  };
}
