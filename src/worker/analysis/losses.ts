/** Claim arithmetic: one row per claim, counted by date of loss inside the look-back. */
import type { ClaimRow, LossPeriod, LossStats } from '../../shared/domain';
import { addMoney, knownFigure, sumKnown } from './amounts';
import { printDay, toDay } from './calendar';
import { classifyCause } from './causes';
import type { LookbackDates, Lookback } from './loss-coverage';
import { lookback, lossCoverage } from './loss-coverage';
import { nameSimilarity, normalizeInsuredName } from './names';
import { foldWords, isBlank, wordOverlap } from './text';

export const claimPaid = (claim: ClaimRow): number | null => knownFigure(claim.paid);
export const claimReserve = (claim: ClaimRow): number | null => knownFigure(claim.reserved);

/** The printed incurred amount, otherwise paid plus reserved. Null when none of the three is known. */
export const claimIncurred = (claim: ClaimRow): number | null => knownFigure(claim.incurred) ?? sumKnown([claim.paid, claim.reserved]);

/** Null when it cannot be told. Money held in reserve means the claim is open even if the status is not printed. */
export function isOpenClaim(claim: ClaimRow): boolean | null {
  if (claim.status !== null) return claim.status === 'open';
  return (claimReserve(claim) ?? 0) > 0 ? true : null;
}

export const claimCause = (claim: ClaimRow): string | null => claim.cause ?? classifyCause(claim.description);

/** Claim number reduced to letters and digits, so "HM-2025-0417" and "HM 2025 0417" are equal. Null when there is none. */
export function claimNumberKey(claim: Pick<ClaimRow, 'claimNumber'>): string | null {
  return isBlank(claim.claimNumber) ? null : foldWords(claim.claimNumber!).replace(/ /g, '');
}

/** "claim HM-2025-0417 (fire, August 14, 2025)" */
export function describeClaim(claim: ClaimRow): string {
  const about = [claimCause(claim), isBlank(claim.dateOfLoss) ? null : printDay(claim.dateOfLoss!)].filter(Boolean).join(', ');
  const number = claimNumberKey(claim) === null ? 'a claim without a readable number' : `claim ${claim.claimNumber!.trim()}`;
  return about ? `${number} (${about})` : number;
}

/** The policy period a claim was printed under. When several fit, the one printed closest above the claim. */
export function periodOf(claim: ClaimRow, periods: LossPeriod[]): LossPeriod | null {
  const report = periods.filter((period) => period.source.docId === claim.source.docId);
  const day = toDay(claim.dateOfLoss);
  const containing = day === null ? [] : report.filter((period) => (toDay(period.from) ?? '9999') <= day && day <= (toDay(period.to) ?? ''));
  const candidates = containing.length > 0 ? containing : report;
  const position = claim.source.start ?? 0;
  const above = candidates.filter((period) => (period.source.start ?? 0) <= position);
  return (above.length > 0 ? above : candidates).reduce<LossPeriod | null>((nearest, period) => (nearest === null || (period.source.start ?? 0) >= (nearest.source.start ?? 0) ? period : nearest), null);
}

function carriersDiffer(a: string | null, b: string | null): boolean {
  if (isBlank(a) || isBlank(b)) return false;
  const [left, right] = [normalizeInsuredName(a!), normalizeInsuredName(b!)];
  return !left.startsWith(right) && !right.startsWith(left) && nameSimilarity(left, right) < 0.8;
}

function describedAlike(a: ClaimRow, b: ClaimRow): boolean {
  const [causeA, causeB] = [claimCause(a), claimCause(b)];
  if (causeA !== null && causeB !== null) return causeA === causeB;
  return wordOverlap(foldWords(a.description ?? '').split(' '), foldWords(b.description ?? '').split(' ')) >= 0.6;
}

function isSameClaim(a: ClaimRow, b: ClaimRow): boolean {
  const sameReport = a.source.docId === b.source.docId;
  const [dayA, dayB] = [toDay(a.dateOfLoss), toDay(b.dateOfLoss)];
  const [numberA, numberB] = [claimNumberKey(a), claimNumberKey(b)];
  if (numberA !== null && numberB !== null) {
    // Carriers reuse short numbers, so a shared number with a different date is only one claim when the same carrier printed both reports.
    const datesDiffer = dayA !== null && dayB !== null && dayA !== dayB;
    return numberA === numberB && !(datesDiffer && (sameReport || carriersDiffer(a.carrier, b.carrier)));
  }
  // Without two numbers to compare, only the same event in two different loss runs is one claim.
  return !sameReport && dayA !== null && dayA === dayB && !carriersDiffer(a.carrier, b.carrier) && describedAlike(a, b);
}

/** One claim number can carry several coverage lines in a single report. They are one claim, and their amounts add up. */
function combineLines(lines: ClaimRow[]): ClaimRow {
  const distinct = [...new Map(lines.map((line) => [JSON.stringify([line.line, line.description, line.paid, line.reserved, line.incurred]), line])).values()];
  const first = distinct[0]!;
  if (distinct.length === 1) return first;
  return {
    ...first,
    paid: sumKnown(distinct.map((line) => line.paid)),
    reserved: sumKnown(distinct.map((line) => line.reserved)),
    incurred: sumKnown(distinct.map(claimIncurred)),
    status: distinct.some((line) => line.status === 'open') ? 'open' : first.status,
    verified: distinct.every((line) => line.verified),
  };
}

/** The version with the latest valuation. When valuations tie or are unknown, the higher amount, so losses are never understated. */
function latestVersion(rows: ClaimRow[], periods: LossPeriod[]): ClaimRow {
  const byReport = new Map<string, ClaimRow[]>();
  for (const row of rows) {
    const valuation = toDay(periodOf(row, periods)?.valuationDate) ?? '';
    const key = `${valuation}|${row.source.docId}`;
    byReport.set(key, [...(byReport.get(key) ?? []), row]);
  }
  const versions = [...byReport].map(([key, lines]) => ({ valuation: key.slice(0, key.indexOf('|')), claim: combineLines(lines) }));
  versions.sort((a, b) => b.valuation.localeCompare(a.valuation) || (claimIncurred(b.claim) ?? 0) - (claimIncurred(a.claim) ?? 0));
  return versions[0]!.claim;
}

/** One row per claim. The same claim in two loss runs is counted once, at its later valuation. */
export function uniqueClaims(claims: ClaimRow[], periods: LossPeriod[]): ClaimRow[] {
  const groups = new Set<ClaimRow[]>();
  // Two rows can only be one claim when they share a number or a date, so only those are compared.
  const byTrait = new Map<string, Set<ClaimRow[]>>();
  for (const claim of claims) {
    const traits = [`number ${claimNumberKey(claim) ?? ''}`, `date ${toDay(claim.dateOfLoss) ?? ''}`];
    const candidates = traits.flatMap((trait) => [...(byTrait.get(trait) ?? [])]);
    const group = candidates.find((rows) => rows.some((row) => isSameClaim(row, claim))) ?? [];
    group.push(claim);
    groups.add(group);
    for (const trait of traits) byTrait.set(trait, (byTrait.get(trait) ?? new Set()).add(group));
  }
  return [...groups].map((rows) => (rows.length === 1 ? rows[0]! : latestVersion(rows, periods)));
}

/** "unknown" when the date of loss is missing or lies after the latest valuation (or after receipt when no valuation is later), which no real loss can. */
export function placeClaim(claim: ClaimRow, window: Lookback, receivedAt: string, latestValuation?: string | null): 'inside' | 'outside' | 'unknown' {
  const day = toDay(claim.dateOfLoss);
  const latest = [receivedAt.slice(0, 10), toDay(latestValuation)].filter((d): d is string => d !== null).sort().at(-1)!;
  if (day === null || day > latest) return 'unknown';
  return day >= window.from && day <= window.to ? 'inside' : 'outside';
}

export const totalIncurred = (claims: ClaimRow[]): number => addMoney(claims.map((claim) => claimIncurred(claim) ?? 0));

export function computeLossStats(claims: ClaimRow[], periods: LossPeriod[], dates: LookbackDates): LossStats {
  const unique = uniqueClaims(claims, periods);
  const window = lookback(dates);
  const coverage = lossCoverage(periods, dates);
  const recent = unique.filter((claim) => placeClaim(claim, window, dates.receivedAt, coverage.latestValuation) === 'inside');
  const open = unique.filter((claim) => isOpenClaim(claim) === true);
  const largest = unique.reduce<ClaimRow | null>((top, claim) => ((claimIncurred(claim) ?? 0) > (top ? claimIncurred(top)! : 0) ? claim : top), null);
  return {
    claimCount: unique.length,
    fiveYearCount: recent.length,
    totalIncurred: totalIncurred(unique),
    fiveYearIncurred: totalIncurred(recent),
    totalPaid: addMoney(unique.map((claim) => claimPaid(claim) ?? 0)),
    openCount: open.length,
    openReserve: addMoney(open.map((claim) => claimReserve(claim) ?? 0)),
    largest: largest ? { claimId: largest.id, incurred: claimIncurred(largest)!, description: largest.description } : null,
    yearsCovered: coverage.yearsCovered,
    gaps: coverage.gaps,
    latestValuation: coverage.latestValuation,
  };
}
