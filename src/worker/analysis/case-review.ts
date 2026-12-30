/** Figures that both the issue checks and the guide checks use, derived once so the two can never disagree. */
import type { ClaimRow } from '../../shared/domain';
import type { CaseFile } from '../contracts';
import { dayFact, establishedYear } from './facts';
import type { LookbackDates, LossCoverage } from './loss-coverage';
import { LOOKBACK_YEARS, lookback, lossCoverage } from './loss-coverage';
import { isOpenClaim, placeClaim, uniqueClaims } from './losses';

export interface LossReview {
  /** One row per claim. */
  claims: ClaimRow[];
  /** Claims with a date of loss inside the look-back. */
  recent: ClaimRow[];
  /** Claims that cannot be placed because the date of loss is missing or impossible. */
  undated: ClaimRow[];
  open: ClaimRow[];
  coverage: LossCoverage;
  /** True when the loss runs speak for the whole look-back, so a count or a sum is final. */
  complete: boolean;
}

export function lossDates(file: CaseFile): LookbackDates {
  return { effectiveDate: dayFact(file, 'effective_date'), receivedAt: file.receivedAt, establishedYear: establishedYear(file) };
}

export function reviewLosses(file: CaseFile, years = LOOKBACK_YEARS): LossReview {
  const dates = lossDates(file);
  const claims = uniqueClaims(file.losses.claims, file.losses.periods);
  const window = lookback(dates, years);
  const coverage = lossCoverage(file.losses.periods, dates, years);
  return {
    claims,
    recent: claims.filter((claim) => placeClaim(claim, window, file.receivedAt, coverage.latestValuation) === 'inside'),
    undated: claims.filter((claim) => placeClaim(claim, window, file.receivedAt, coverage.latestValuation) === 'unknown'),
    open: claims.filter((claim) => isOpenClaim(claim) === true),
    coverage,
    complete: coverage.gaps.length === 0 && file.losses.periods.length > 0,
  };
}

export const hasDocument = (file: CaseFile, docClass: string): boolean => file.documents.some((document) => document.docClass === docClass);

/** Business classes and occupancies that serve alcohol, which the guide calls hotels, restaurants and venues. */
export const HOSPITALITY_CLASSES: readonly string[] = ['hospitality', 'restaurant'];
