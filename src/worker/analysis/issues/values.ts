/** Insured values and location counts: do the application and the schedule tell the same story? */
import type { Issue, SourceRef } from '../../../shared/domain';
import { formatMoney, plural } from '../../../shared/format';
import { addMoney, knownFigure, sumKnown } from '../amounts';
import { refForText } from '../evidence';
import { locationName, locationValue, sumOfParts, valueRef } from '../exposure';
import { factOf, numberFact } from '../facts';
import { numberParam, ruleWithCheck } from '../guide-params';
import type { DifferenceExplanation, TivComparison } from '../reconcile';
import { compareTiv, countsAsLocations, exceedsTolerance, explainDifference, hasSwappedDigits, limitsBetween } from '../reconcile';
import { formatPercent, joinNames } from '../text';
import type { Detector, Inspection } from './issue';
import { createIssue, issueValue } from './issue';

/** Used when a guide version has no reconciliation rule. */
const DEFAULT_TIV_TOLERANCE_PERCENT = 1;

/** Printed totals may be rounded, by up to a dollar for each row. */
const isRoundingOnly = (difference: number, rows: number): boolean => Math.abs(difference) <= Math.max(1, rows);

const SWAPPED_DIGITS = 'The two figures differ only by two exchanged digits, which suggests a typing error.';

function describeExplanation(explanation: DifferenceExplanation, difference: number): string {
  const exact = Math.abs(Math.abs(difference) - explanation.value) < 1;
  const equals = exact ? 'That is exactly' : `That is within ${formatMoney(Math.abs(Math.abs(difference) - explanation.value))} of`;
  const statement = `${equals} ${explanation.subject}`;
  if (explanation.ambiguous) return `${statement}.`;
  return difference > 0 ? `${statement}, which the application appears to leave out.` : `${statement}, which the application may count twice.`;
}

function describeLimits({ context }: Inspection, { declared, schedule }: TivComparison): string {
  return limitsBetween(context.guide, declared, schedule).map(({ rule, limit }) => {
    const [above, below] = schedule > declared ? ['schedule', 'application'] : ['application', 'schedule'];
    const consequence = rule.effect === 'refer' ? 'the answer decides who has authority over this file' : 'the answer decides whether the file is within capacity';
    return `The ${above} total is above the ${formatMoney(limit)} limit in ${rule.id} and the ${below} total is not, so ${consequence}.`;
  }).join(' ');
}

const tivMismatch: Detector = (inspection) => {
  const { file, context } = inspection;
  const rule = ruleWithCheck(context.guide, 'tiv_mismatch_over');
  const comparison = compareTiv(file.totals);
  if (!comparison || !exceedsTolerance(comparison, numberParam(rule, 'percent') ?? DEFAULT_TIV_TOLERANCE_PERCENT)) return [];

  const { declared, schedule, difference, percent } = comparison;
  const gap = formatMoney(Math.abs(difference));
  const direction = difference > 0 ? 'lower' : 'higher';
  const explanation = explainDifference(file.locations, file.totals, difference);
  const withoutValue = file.locations.filter((location) => locationValue(location) === null);
  const matchesPrinted = file.totals.scheduleStatedTiv !== null && isRoundingOnly(declared - file.totals.scheduleStatedTiv, 1);
  const source = factOf(file, 'declared_tiv')?.sources[0];
  return [createIssue({
    code: 'tiv_mismatch', kind: 'conflict', severity: 'blocking', title: `Application total is ${gap} ${direction} than the schedule`,
    detail: [
      `The application declares ${formatMoney(declared)} and the schedule rows add up to ${formatMoney(schedule)}, a difference of ${gap} or ${formatPercent(percent)}.`,
      explanation ? describeExplanation(explanation, difference) : hasSwappedDigits(declared, schedule) ? SWAPPED_DIGITS : '',
      matchesPrinted ? 'The application figure equals the total printed on the schedule, which is not the sum of its rows.' : '',
      withoutValue.length > 0 ? `The schedule shows no value for ${joinNames(withoutValue.map(locationName))}, which could account for part of it.` : '',
      describeLimits(inspection, comparison),
    ].filter(Boolean).join(' '),
    values: [
      issueValue('Application', formatMoney(declared), declared, source),
      issueValue('Schedule of values', formatMoney(schedule), schedule, file.totals.tivSource[0]),
    ],
    evidence: [source, ...file.totals.tivSource],
    ruleIds: [rule?.id, ...limitsBetween(context.guide, declared, schedule).map((crossed) => crossed.rule.id)],
    brokerAsk: [
      `The application shows a total insured value of ${formatMoney(declared)} and the schedule adds up to ${formatMoney(schedule)}, a difference of ${gap}.`,
      explanation ? `The difference matches ${explanation.subject}.` : '',
      'Please confirm the correct total and send a corrected application or schedule.',
    ].filter(Boolean).join(' '),
  })];
};

const locationCount: Detector = ({ file, context }) => {
  const declared = numberFact(file, 'declared_location_count');
  const { rows, addresses } = countsAsLocations(file.locations);
  if (declared === null || rows === 0 || declared === rows || declared === addresses) return [];
  const source = factOf(file, 'declared_location_count')?.sources[0];
  const listed = rows <= 6 ? `: ${joinNames(file.locations.map(locationName))}` : '';
  return [createIssue({
    code: 'location_count_mismatch', kind: 'conflict', severity: 'material', title: `Application lists ${plural(declared, 'location')} and the schedule lists ${rows}`,
    detail: `The application declares ${plural(declared, 'location')}. The schedule has ${plural(rows, 'row')}${listed}.`,
    values: [
      issueValue('Application', plural(declared, 'location'), declared, source),
      issueValue('Schedule of values', plural(rows, 'location'), rows, file.locations[0]!.sources.name ?? file.locations[0]!.sources.address ?? valueRef(file.locations[0]!)),
    ],
    evidence: [source, ...file.locations.map((location) => location.sources.name ?? location.sources.address ?? valueRef(location))],
    ruleIds: [ruleWithCheck(context.guide, 'tiv_mismatch_over')?.id],
    brokerAsk: `The application lists ${plural(declared, 'location')} and the schedule lists ${rows}. Please confirm which is correct.`,
  })];
};

/** Finds a printed amount in the schedule. The total is normally the last place it appears. */
function printedAmountRef({ context }: Inspection, amount: number): SourceRef | null {
  for (const document of context.texts.filter((text) => text.docClass === 'schedule_of_values')) {
    for (const written of [amount.toLocaleString('en-US'), String(amount)]) {
      const at = document.text.lastIndexOf(written);
      const embedded = /[\d,.]/.test(document.text[at - 1] ?? '') || /^(?:\d|,\d)/.test(document.text.slice(at + written.length));
      if (at >= 0 && !embedded) return refForText(document, at, at + written.length);
    }
  }
  return null;
}

const scheduleTotals: Detector = (inspection) => {
  const { file, context } = inspection;
  const ruleIds = [ruleWithCheck(context.guide, 'tiv_mismatch_over')?.id];
  const misprinted = file.locations.flatMap((location) => {
    const [parts, printed] = [sumOfParts(location), knownFigure(location.statedTotal)];
    return parts !== null && printed !== null && !isRoundingOnly(printed - parts, 1) ? [{ location, parts, printed }] : [];
  });
  const { scheduleTiv: sum, scheduleStatedTiv: printedTotal } = file.totals;

  if (sum !== null && printedTotal !== null && !isRoundingOnly(printedTotal - sum, file.locations.length)) {
    const difference = addMoney([sum, -printedTotal]);
    const printedRows = file.locations.map((location) => knownFigure(location.statedTotal));
    const rowsExplainIt = misprinted.length > 0 && !printedRows.includes(null) && isRoundingOnly(sumKnown(printedRows)! - printedTotal, printedRows.length);
    const ref = printedAmountRef(inspection, printedTotal);
    return [createIssue({
      code: 'schedule_total_error', kind: 'conflict', severity: 'material', title: `Schedule prints ${formatMoney(printedTotal)} but its rows add up to ${formatMoney(sum)}`,
      detail: [
        `The printed total is ${formatMoney(Math.abs(difference))} ${difference > 0 ? 'lower' : 'higher'} than the sum of the ${plural(file.locations.length, 'row')}. The computed sum is used.`,
        misprinted.length > 0 ? `The printed row total also differs from its values for ${joinNames(misprinted.map((row) => locationName(row.location)))}.` : '',
        hasSwappedDigits(printedTotal, sum) ? SWAPPED_DIGITS : '',
        rowsExplainIt ? 'The printed row totals do add up to it, so the schedule may count a value besides building, contents and business income.' : '',
      ].filter(Boolean).join(' '),
      values: [issueValue('Printed total', formatMoney(printedTotal), printedTotal, ref), issueValue('Sum of the rows', formatMoney(sum), sum, file.totals.tivSource[0])],
      evidence: [ref, ...file.totals.tivSource],
      ruleIds,
      brokerAsk: `The schedule shows a total of ${formatMoney(printedTotal)}, but its rows add up to ${formatMoney(sum)}. Please confirm the values and send a corrected schedule.`,
    })];
  }

  return misprinted.map(({ location, parts, printed }): Issue => createIssue({
    code: 'schedule_total_error', subject: location.id, kind: 'conflict', severity: 'material', title: `Printed total for ${locationName(location)} is not the sum of its values`,
    detail: `The schedule prints ${formatMoney(printed)} for this row. Building, contents and business income add up to ${formatMoney(parts)}. The computed sum is used.`,
    values: [issueValue('Printed row total', formatMoney(printed), printed, location.sources.statedTotal), issueValue('Sum of its values', formatMoney(parts), parts, location.sources.building ?? location.sources.contents)],
    evidence: [location.sources.statedTotal, location.sources.building, location.sources.contents, location.sources.businessIncome],
    ruleIds,
    brokerAsk: `The schedule shows a total of ${formatMoney(printed)} for ${locationName(location)}, but its values add up to ${formatMoney(parts)}. Please confirm the values for this location.`,
  }));
};

export const valueDetectors: Detector[] = [tivMismatch, locationCount, scheduleTotals];
