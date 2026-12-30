/** The insured as a business: size, territory, age, class protections and liability exposure. */
import type { FactKey } from '../../../shared/domain';
import { formatDate, plural } from '../../../shared/format';
import { addYears, yearIsBefore } from '../calendar';
import { HOSPITALITY_CLASSES } from '../case-review';
import { classProtection } from '../class-protection';
import { locationName, valueRef } from '../exposure';
import { factOf, textFact } from '../facts';
import { classLabel, possibleClasses } from '../occupancy';
import { isOutsideUnitedStates, stateCode } from '../places';
import { closingQuote, foldWords, formatPercent, joinNames } from '../text';
import type { Check, CheckResult } from './check';
import { money, statedNumber, undetermined, withNumbers } from './check';

export const sizeAndTerritory = withNumbers(['minimum', 'maximum'], ({ minimum, maximum }, { file }): CheckResult => {
  const revenue = statedNumber(file, 'annual_revenue');
  const isOutside = (amount: number) => amount < minimum || amount > maximum;
  const range = `${money(minimum)} to ${money(maximum)}`;
  const abroad = file.locations.filter((location) => isOutsideUnitedStates(location.state));
  const unplaced = file.locations.filter((location) => stateCode(location.state) === null && !abroad.includes(location));
  const found = {
    inputs: { 'Annual revenue': revenue.display, Range: range },
    evidence: [...revenue.sources, ...[...abroad, ...unplaced].map((location) => location.sources.address ?? valueRef(location))],
    factIds: [revenue.factId],
  };

  const reasons: string[] = [];
  if (revenue.value !== null && revenue.all.every(isOutside)) reasons.push(revenue.value < minimum ? `Annual revenue is ${money(revenue.value)}, below the ${money(minimum)} minimum.` : `Annual revenue is ${money(revenue.value)}, above the ${money(maximum)} maximum.`);
  if (abroad.length > 0) reasons.push(`${joinNames(abroad.map(locationName))} ${abroad.length === 1 ? 'is' : 'are'} outside the United States.`);
  if (reasons.length > 0) return { ...found, outcome: 'triggered', explanation: reasons.join(' ') };

  if (revenue.value === null) reasons.push(`Annual revenue is not stated. The guide covers ${range}.`);
  else if (revenue.all.some(isOutside)) reasons.push(`The documents give ${joinNames(revenue.all.map(money))} for annual revenue. The guide covers ${range}.`);
  if (file.locations.length === 0) reasons.push('There is no schedule of values to show where the locations are.');
  if (unplaced.length > 0) reasons.push(`No US state could be read for ${joinNames(unplaced.map(locationName))}.`);
  if (reasons.length > 0) return { ...found, outcome: 'undetermined', explanation: reasons.join(' ') };
  return { ...found, outcome: 'satisfied', explanation: `Annual revenue is ${money(revenue.value!)}, within ${range}, and every location is in the United States.` };
});

const yearIn = (value: unknown): number | null => {
  const match = /\b(1[789]\d\d|20\d\d)\b/.exec(String(value ?? ''));
  return match ? Number(match[1]) : null;
};

export const newVenture = withNumbers(['years'], ({ years }, { file }): CheckResult => {
  const established = statedNumber(file, 'year_established', yearIn);
  const received = file.receivedAt.slice(0, 10);
  const cutoff = addYears(received, -years);
  const found = { inputs: { Established: established.value === null ? 'Not provided' : String(established.value), Minimum: plural(years, 'year') }, evidence: established.sources, factIds: [established.factId] };
  if (established.value === null) return { ...found, outcome: 'undetermined', explanation: `The year the business was established is not stated. The guide asks for ${plural(years, 'year')} of operation.` };
  if (established.value > Number(received.slice(0, 4))) return { ...found, outcome: 'undetermined', explanation: `The stated year, ${established.value}, is after the submission arrived.` };

  // On the first day of the year, a business from that same year can only be as old as the limit or younger.
  const answers = new Set(established.all.map((year) => (cutoff === `${year}-01-01` ? 'unclear' : yearIsBefore(year, cutoff))));
  if (answers.size > 1) return { ...found, outcome: 'undetermined', explanation: `The documents give ${joinNames(established.all.map(String))} as the year the business was established.` };
  if (answers.has('unclear')) return { ...found, outcome: 'undetermined', explanation: `The business was established in ${established.value}. The month decides whether that is ${plural(years, 'full year')} before ${formatDate(received)}.` };
  return answers.has('no')
    ? { ...found, outcome: 'triggered', explanation: `The business was established in ${established.value}, fewer than ${plural(years, 'year')} before the submission arrived.` }
    : { ...found, outcome: 'satisfied', explanation: `The business was established in ${established.value}, more than ${plural(years, 'year')} before the submission arrived.` };
});

export const documentedProtection: Check = ({ rule, file }) => {
  const protection = classProtection(rule, file);
  if (protection === null) return undetermined('The guide does not name the classes and the protection for this rule.');
  const { status, key, fact, classes } = protection;
  const subject = key.replace(/_/g, ' ');
  const covered = joinNames(classes.map(classLabel));
  const { businessClass } = file;
  const found = { evidence: fact?.sources ?? [], factIds: [fact?.id], inputs: { 'Class of business': businessClass ? classLabel(businessClass.value) : 'Not known' } };
  switch (status) {
    case 'documented':
      return { ...found, outcome: 'satisfied', explanation: `The file documents ${subject}: ${closingQuote(fact!.display)}` };
    case 'partial':
      return { ...found, outcome: 'triggered', explanation: `The class of business is ${classLabel(businessClass!.value)} and the file documents ${subject} only in part. Nothing describes ${joinNames(fact!.openParts!)}.` };
    case 'missing':
      return { ...found, outcome: 'triggered', explanation: `The class of business is ${classLabel(businessClass!.value)} and nothing on file documents ${subject}.` };
    case 'not_required':
      return { ...found, evidence: [], factIds: [], outcome: 'not_applicable', explanation: `The class of business is ${classLabel(businessClass!.value)}. The rule covers ${covered}.` };
    case 'class_unclear':
      return { ...found, outcome: 'undetermined', explanation: `${businessClass === null ? 'The class of business is not known' : `The class of business may not be ${classLabel(businessClass.value)}`}. The rule covers ${covered}.` };
  }
};

const LIABILITY = /\bgeneral liability\b|\bc?gl\b|\bliability\b|\bpackage\b/;

export const liabilityLimits = withNumbers(['occurrence', 'aggregate'], (limits, { file }): CheckResult => {
  const requested = ([['each occurrence', 'gl_each_occurrence', limits.occurrence], ['general aggregate', 'gl_general_aggregate', limits.aggregate]] as Array<[string, FactKey, number]>)
    .map(([label, key, limit]) => ({ label, limit, ...statedNumber(file, key) }));
  const lines = textFact(file, 'coverage_lines');
  const found = {
    inputs: { 'Each occurrence': requested[0]!.display, 'General aggregate': requested[1]!.display, Limits: `${money(limits.occurrence)} / ${money(limits.aggregate)}` },
    evidence: requested.flatMap((entry) => entry.sources),
    factIds: requested.map((entry) => entry.factId),
  };
  const standard = `Standard authority is ${money(limits.occurrence)} each occurrence and ${money(limits.aggregate)} general aggregate.`;
  if (lines !== null && !LIABILITY.test(foldWords(lines)) && requested.every(({ value }) => value === null)) {
    return { outcome: 'not_applicable', explanation: 'General liability is not among the requested lines.', factIds: [factOf(file, 'coverage_lines')?.id], evidence: factOf(file, 'coverage_lines')?.sources ?? [] };
  }
  const over = requested.filter(({ value, all, limit }) => value !== null && all.every((amount) => amount > limit));
  if (over.length > 0) return { ...found, outcome: 'triggered', explanation: `The requested ${joinNames(over.map(({ value, label }) => `${money(value!)} ${label}`))} ${over.length === 1 ? 'is' : 'are'} above standard authority. ${standard}` };
  const disputed = requested.filter(({ all, limit }) => all.some((amount) => amount > limit));
  if (disputed.length > 0) return { ...found, outcome: 'undetermined', explanation: `The documents give ${joinNames(disputed.map(({ all, label }) => `${joinNames(all.map(money))} for the ${label} limit`))}. ${standard}` };
  const missing = requested.filter(({ value }) => value === null);
  if (missing.length > 0) return { ...found, outcome: 'undetermined', explanation: `The requested ${missing.length === 1 ? `${missing[0]!.label} limit is` : 'liability limits are'} not stated. ${standard}` };
  return { ...found, outcome: 'satisfied', explanation: `The requested limits are ${money(requested[0]!.value!)} each occurrence and ${money(requested[1]!.value!)} general aggregate, within standard authority.` };
});

/** Share of receipts as a percentage. An answer that covers several locations counts at its highest figure. */
function alcoholShare(value: unknown): number | null {
  if (value === false) return 0;
  if (typeof value === 'number') return value >= 0 && value <= 100 ? value : null;
  if (typeof value !== 'string') return null;
  if (/^(?:no|none|nil|n)\b/.test(foldWords(value))) return 0;
  const shares = [...value.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/gi)].map((match) => Number(match[1]));
  return shares.length > 0 ? Math.max(...shares) : null;
}

export const alcoholReceipts = withNumbers(['percent'], ({ percent }, { file }): CheckResult => {
  const share = statedNumber(file, 'liquor_receipts_percent', alcoholShare);
  const { businessClass } = file;
  const found = { inputs: { 'Alcohol share of receipts': share.value === null ? 'Not provided' : formatPercent(share.value), Limit: formatPercent(percent) }, evidence: share.sources, factIds: [share.factId] };
  if (share.value === null) {
    if (businessClass === null || possibleClasses(businessClass).some((each) => HOSPITALITY_CLASSES.includes(each))) {
      return { ...found, outcome: 'undetermined', explanation: `The share of receipts from alcohol is not stated. The limit is ${formatPercent(percent)}.` };
    }
    return { outcome: 'not_applicable', explanation: `The class of business is ${classLabel(businessClass.value)}. The rule covers hotels, restaurants and venues.` };
  }
  // A spreadsheet stores 28% as 0.28, so a value below one can mean either.
  if (share.value > 0 && share.value < 1) return { ...found, outcome: 'undetermined', explanation: `The stated share of ${share.value} could mean ${formatPercent(share.value)} or ${formatPercent(share.value * 100)}. The limit is ${formatPercent(percent)}.` };
  if (share.all.every((value) => value > percent)) return { ...found, outcome: 'triggered', explanation: `Alcohol is ${formatPercent(share.value)} of receipts, above the ${formatPercent(percent)} limit.` };
  if (share.all.some((value) => value > percent)) return { ...found, outcome: 'undetermined', explanation: `The documents give ${joinNames(share.all.map(formatPercent))} as the alcohol share of receipts. The limit is ${formatPercent(percent)}.` };
  return { ...found, outcome: 'satisfied', explanation: `Alcohol is ${formatPercent(share.value)} of receipts, within the ${formatPercent(percent)} limit.` };
});
