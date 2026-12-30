/** Loss history: years covered, currency, frequency, severity, open claims and water damage. */
import type { ClaimRow } from '../../../shared/domain';
import { daysBetween, formatDate, plural } from '../../../shared/format';
import type { CaseFile } from '../../contracts';
import type { LossReview } from '../case-review';
import { hasDocument, reviewLosses } from '../case-review';
import { establishedYear, factOf, isDocumented } from '../facts';
import { claimCause, claimIncurred, claimReserve, describeClaim, isOpenClaim, totalIncurred } from '../losses';
import { capitalize, closingQuote, joinNames } from '../text';
import type { CheckResult } from './check';
import { amountInput, money, undetermined, withNumbers } from './check';

const hasLossRun = (file: CaseFile): boolean => hasDocument(file, 'loss_run') || file.losses.periods.length > 0;
const NO_LOSS_RUN = 'No loss run is on file.';
const claimRefs = (claims: ClaimRow[]) => claims.map((claim) => claim.source);
const effectiveDateId = (file: CaseFile) => factOf(file, 'effective_date')?.id;

/** Said when a figure is below its limit but the history behind it has holes. */
const partialHistory = ({ coverage }: LossReview): string => `The loss runs do not cover all of the last ${plural(coverage.years, 'year')}, so more claims are possible.`;

export const yearsOfLossRuns = withNumbers(['years'], ({ years }, { file }): CheckResult => {
  const { coverage } = reviewLosses(file, years);
  const before = formatDate(coverage.lookback.to);
  const factIds = [effectiveDateId(file)];
  if (!hasLossRun(file)) return { outcome: 'triggered', factIds, inputs: { 'Policy years covered': '0', Required: String(years) }, explanation: `${NO_LOSS_RUN} The guide asks for the ${plural(years, 'year')} before ${before}.` };

  const found = { factIds, inputs: { 'Policy years covered': `${coverage.yearsCovered} of ${coverage.yearsExpected}`, Required: String(years) }, evidence: file.losses.periods.map((period) => period.source) };
  if (coverage.unreadable.length === file.losses.periods.length) return undetermined('The loss runs on file do not show which policy periods they cover.', found);
  if (coverage.gaps.length > 0) {
    const gaps = joinNames(coverage.gaps.map((gap) => `${formatDate(gap.from)} to ${formatDate(gap.to)}`));
    return { ...found, outcome: 'triggered', explanation: `The loss runs cover ${coverage.yearsCovered} of the ${plural(coverage.yearsExpected, 'policy year')} before ${before}. Nothing covers ${gaps}.` };
  }
  const everyYear = coverage.yearsExpected === 1 ? 'the only policy year' : coverage.yearsExpected === 2 ? 'both policy years' : `all ${coverage.yearsExpected} policy years`;
  const share = coverage.yearsCovered === coverage.yearsExpected ? everyYear : `${coverage.yearsCovered} of the ${coverage.yearsExpected} policy years`;
  const reach = coverage.yearsCovered === coverage.yearsExpected || coverage.latestValuation === null ? '' : `, up to their latest valuation on ${formatDate(coverage.latestValuation)}`;
  const youngBusiness = coverage.yearsExpected < years ? ` The business was established in ${establishedYear(file)}, so there are no earlier years to cover.` : '';
  return { ...found, outcome: 'satisfied', explanation: `The loss runs cover ${share} before ${before}${reach}.${youngBusiness}` };
});

export const lossRunCurrency = withNumbers(['days'], ({ days }, { file }): CheckResult => {
  if (!hasLossRun(file)) return undetermined(NO_LOSS_RUN);
  const { latestValuation } = reviewLosses(file).coverage;
  const evidence = file.losses.periods.filter((period) => latestValuation === null || period.valuationDate?.startsWith(latestValuation)).map((period) => period.source);
  if (latestValuation === null) return undetermined(`No valuation date could be read from the loss runs. The guide asks for one within ${plural(days, 'day')} of receipt.`, { evidence });
  const age = daysBetween(latestValuation, file.receivedAt);
  const when = age <= 0 ? 'on or after the day the submission arrived' : `${plural(age, 'day')} before the submission arrived`;
  return {
    outcome: age > days ? 'triggered' : 'satisfied', evidence,
    inputs: { 'Latest valuation': formatDate(latestValuation, 'short'), Limit: plural(days, 'day') },
    explanation: `The latest loss run is valued ${formatDate(latestValuation)}, ${when}. The guide accepts up to ${plural(days, 'day')}.`,
  };
});

export const claimFrequency = withNumbers(['count'], ({ count }, { file }): CheckResult => {
  if (!hasLossRun(file)) return undetermined(NO_LOSS_RUN);
  const review = reviewLosses(file);
  const { recent, undated, coverage, complete } = review;
  const found = { inputs: { 'Claims in the period': String(recent.length), Limit: String(count) }, evidence: claimRefs(recent), factIds: [effectiveDateId(file)] };
  const shown = `${recent.length === 0 ? 'No claim' : plural(recent.length, 'claim')} ${recent.length <= 1 ? 'is' : 'are'} dated within the last ${plural(coverage.years, 'year')}.`;
  const limit = `The limit is ${count}.`;
  if (recent.length > count) return { ...found, outcome: 'triggered', explanation: `${shown} ${limit}` };
  if (recent.length + undated.length > count) return { ...found, evidence: claimRefs([...recent, ...undated]), outcome: 'undetermined', explanation: `${shown} ${capitalize(plural(undated.length, 'more claim'))} ${undated.length === 1 ? 'has' : 'have'} no usable date of loss. ${limit}` };
  if (!complete) return { ...found, outcome: 'undetermined', explanation: `${shown} ${partialHistory(review)} ${limit}` };
  return { ...found, outcome: 'satisfied', explanation: `${shown} ${limit}` };
});

export const lossSeverity = withNumbers(['amount'], ({ amount }, { file }): CheckResult => {
  if (!hasLossRun(file)) return undetermined(NO_LOSS_RUN);
  const review = reviewLosses(file);
  const { recent, undated, coverage, complete } = review;
  const total = totalIncurred(recent);
  const unpriced = recent.filter((claim) => claimIncurred(claim) === null);
  const found = { inputs: { 'Incurred in the period': money(total), Limit: money(amount) }, evidence: claimRefs(recent), factIds: [effectiveDateId(file)] };
  const shown = `Incurred losses over the last ${plural(coverage.years, 'year')} come to ${money(total)}`;
  if (total > amount) return { ...found, outcome: 'triggered', explanation: `${shown}, above the ${money(amount)} limit.` };
  if (unpriced.length > 0) return { ...found, evidence: claimRefs(unpriced), outcome: 'undetermined', explanation: `${shown}. No amount is stated for ${joinNames(unpriced.map(describeClaim))}. The limit is ${money(amount)}.` };
  if (total + totalIncurred(undated) > amount) return { ...found, evidence: claimRefs(undated), outcome: 'undetermined', explanation: `${shown}. ${capitalize(plural(undated.length, 'more claim'))} of ${money(totalIncurred(undated))} ${undated.length === 1 ? 'has' : 'have'} no usable date of loss. The limit is ${money(amount)}.` };
  if (!complete) return { ...found, outcome: 'undetermined', explanation: `${shown}. ${partialHistory(review)} The limit is ${money(amount)}.` };
  return { ...found, outcome: 'satisfied', explanation: `${shown}, within the ${money(amount)} limit.` };
});

export const openReserves = withNumbers(['amount'], ({ amount }, { file }): CheckResult => {
  if (!hasLossRun(file)) return undetermined(NO_LOSS_RUN);
  const review = reviewLosses(file);
  const { open, claims, complete } = review;
  const reserveOf = (claim: ClaimRow) => claimReserve(claim) ?? 0;
  const large = open.filter((claim) => reserveOf(claim) >= amount);
  const highest = open.reduce<ClaimRow | null>((top, claim) => (top === null || reserveOf(claim) > reserveOf(top) ? claim : top), null);
  // Without a reserve amount, any claim that is not known to be closed could be above the limit.
  const unknown = claims.filter((claim) => claimReserve(claim) === null && isOpenClaim(claim) !== false);
  const found = { inputs: { 'Largest open reserve': highest === null ? 'None' : amountInput(claimReserve(highest)), Limit: money(amount) } };
  const rule = `The rule covers open reserves of ${money(amount)} or more.`;
  if (large.length > 0) return { ...found, outcome: 'triggered', evidence: claimRefs(large), explanation: `${capitalize(joinNames(large.map((claim) => `${describeClaim(claim)} is open with ${money(reserveOf(claim))} reserved`)))}. ${rule}` };
  if (unknown.length > 0) return undetermined(`The reserve is not stated for ${joinNames(unknown.map(describeClaim))}. ${rule}`, { ...found, evidence: claimRefs(unknown) });
  if (!complete) return undetermined(`${open.length === 0 ? 'No claim on file is open.' : `The largest open reserve is ${money(reserveOf(highest!))}.`} ${partialHistory(review)} ${rule}`, { ...found, evidence: claimRefs(open) });
  if (highest === null) return { ...found, outcome: 'satisfied', explanation: 'No claim is open.', evidence: file.losses.periods.map((period) => period.source) };
  return { ...found, outcome: 'satisfied', evidence: claimRefs(open), explanation: `The largest open reserve is ${money(reserveOf(highest))}, on ${describeClaim(highest)}. ${rule}` };
});

export const waterDamage = withNumbers(['years'], ({ years }, { file }): CheckResult => {
  if (!hasLossRun(file)) return undetermined(NO_LOSS_RUN);
  const review = reviewLosses(file, years);
  const isWaterDamage = (claim: ClaimRow) => claimCause(claim) === 'water damage';
  const claims = review.recent.filter(isWaterDamage);
  const undated = review.undated.filter(isWaterDamage);
  const remediation = factOf(file, 'water_damage_remediation');
  if (claims.length === 0) {
    if (undated.length > 0) return undetermined(`${capitalize(joinNames(undated.map(describeClaim)))} ${undated.length === 1 ? 'has' : 'have'} no usable date of loss.`, { evidence: claimRefs(undated) });
    if (!review.complete) return undetermined(`No water damage claim is on file. ${partialHistory(review)}`);
    return { outcome: 'not_applicable', explanation: `No water damage claim is dated within the last ${plural(years, 'year')}.` };
  }
  const listed = `The loss runs show ${joinNames(claims.map(describeClaim))}.`;
  const found = { inputs: { 'Water damage claims': String(claims.length), Incurred: money(totalIncurred(claims)) }, factIds: [remediation?.id] };
  return isDocumented(remediation)
    ? { ...found, outcome: 'satisfied', evidence: [...claimRefs(claims), ...remediation!.sources], explanation: `${listed} Repairs are documented: ${closingQuote(remediation!.display)}` }
    : { ...found, outcome: 'triggered', evidence: claimRefs(claims), explanation: `${listed} Nothing on file describes the repair or leak detection.` };
});
