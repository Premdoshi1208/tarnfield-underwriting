/** Who the insured is and when cover should start: do the documents agree? */
import type { FactAlternate, Issue } from '../../../shared/domain';
import { daysBetween, formatDate, plural } from '../../../shared/format';
import { addDays, toDay } from '../calendar';
import { competingValues } from '../competing-values';
import { dayFact, factOf, textFact } from '../facts';
import { numberParam, ruleWithCheck } from '../guide-params';
import { isSameInsuredName, normalizeInsuredName } from '../names';
import { capitalize, isBlank, joinNames } from '../text';
import type { Detector, Inspection } from './issue';
import { createIssue, docClassOf, documentName, issueValue, theDocument } from './issue';

/** One entry for each different value, keeping the first document that states it. */
function distinctBy(alternates: FactAlternate[], keyOf: (alternate: FactAlternate) => string): FactAlternate[] {
  return [...new Map(alternates.toReversed().map((alternate) => [keyOf(alternate), alternate])).values()].toReversed();
}

interface Statement { docId: string | undefined; display: string }

/** "The application requests April 1, 2027 and the email from Dana Whitlock requests April 15, 2027." */
const statements = ({ file }: Inspection, entries: Statement[], verb: string): string =>
  `${capitalize(joinNames(entries.map(({ docId, display }) => `${theDocument(file, docId)} ${verb} ${display}`)))}.`;

/** The same sentence as the broker reads it. */
const statementsForBroker = ({ file }: Inspection, entries: Statement[], verb: string): string =>
  `${capitalize(joinNames(entries.map(({ docId, display }) => `${docClassOf(file, docId) === 'broker_correspondence' ? 'your email' : theDocument(file, docId)} ${verb} ${display}`)))}.`;

const insuredName: Detector = (inspection) => {
  const { file, context } = inspection;
  const fact = factOf(file, 'named_insured');
  const name = textFact(file, 'named_insured');
  if (!fact || name === null || context.nameJudgement?.sameEntity) return [];

  const compare = ({ value }: FactAlternate) => (typeof value !== 'string' || isBlank(value) ? 'not comparable' : isSameInsuredName(name, value) ? 'same' : 'different');
  const others = distinctBy(competingValues(file, context.texts, fact, compare), (alternate) => normalizeInsuredName(String(alternate.value)));
  if (others.length === 0) return [];

  const entries = [{ docId: fact.sources[0]?.docId, display: `"${name}"` }, ...others.map((other) => ({ docId: other.source.docId, display: `"${String(other.value)}"` }))];
  const judged = context.nameJudgement ? ' They were also judged to be different businesses.' : '';
  return [createIssue({
    code: 'insured_name_mismatch', kind: 'conflict', severity: 'blocking', title: 'Documents name different insureds',
    detail: `${statements(inspection, entries, 'names')} The names still differ once punctuation and legal suffixes are removed.${judged}`,
    values: [
      issueValue(documentName(file, fact.sources[0]?.docId), name, name, fact.sources[0]),
      ...others.map((other) => issueValue(documentName(file, other.source.docId), String(other.value), other.value, other.source)),
    ],
    evidence: [...fact.sources, ...others.map((other) => other.source)],
    ruleIds: [ruleWithCheck(context.guide, 'required_documents')?.id],
    brokerAsk: `${statementsForBroker(inspection, entries, 'names')} Please confirm the full legal name of the insured and how the names are related.`,
    ...(context.nameJudgement ? { probability: context.nameJudgement.probability } : {}),
  })];
};

const effectiveDate: Detector = (inspection) => {
  const { file, context } = inspection;
  const rule = ruleWithCheck(context.guide, 'effective_date_window');
  const fact = factOf(file, 'effective_date');
  const effective = dayFact(file, 'effective_date');
  if (!fact || effective === null) {
    return [createIssue({
      code: 'effective_date_missing', kind: 'missing', severity: 'blocking', title: 'Requested effective date is missing',
      detail: 'No document states when cover should start. Loss history is measured back from the date of receipt until it is known.',
      ruleIds: [rule?.id],
      brokerAsk: 'Please confirm the effective date you are requesting.',
    })];
  }

  const issues: Issue[] = [];
  // A loss run prints the dates of past policies. It never requests new cover.
  const compare = ({ value, source }: FactAlternate) => {
    const day = typeof value === 'string' ? toDay(value) : null;
    if (day === null || docClassOf(file, source.docId) === 'loss_run') return 'not comparable';
    return day === effective ? 'same' : 'different';
  };
  const others = distinctBy(competingValues(file, context.texts, fact, compare), (alternate) => toDay(String(alternate.value))!);
  if (others.length > 0) {
    const entries = [{ docId: fact.sources[0]?.docId, display: formatDate(effective) }, ...others.map((other) => ({ docId: other.source.docId, display: formatDate(toDay(String(other.value))) }))];
    issues.push(createIssue({
      code: 'effective_date_mismatch', kind: 'conflict', severity: 'blocking', title: 'Documents request different effective dates',
      detail: statements(inspection, entries, 'requests'),
      values: [
        issueValue(documentName(file, fact.sources[0]?.docId), formatDate(effective), effective, fact.sources[0]),
        ...others.map((other) => issueValue(documentName(file, other.source.docId), formatDate(toDay(String(other.value))), other.value, other.source)),
      ],
      evidence: [...fact.sources, ...others.map((other) => other.source)],
      ruleIds: [rule?.id],
      brokerAsk: `${statementsForBroker(inspection, entries, 'requests')} Please confirm the effective date.`,
    }));
  }

  const [minimum, maximum] = [numberParam(rule, 'minimumDays'), numberParam(rule, 'maximumDays')];
  const received = file.receivedAt.slice(0, 10);
  const lead = daysBetween(received, effective);
  if (minimum !== null && maximum !== null && (lead < minimum || lead > maximum)) {
    const when = lead < 0 ? `${plural(-lead, 'day')} before the submission arrived` : lead === 0 ? 'the day the submission arrived' : `${plural(lead, 'day')} after the submission arrived`;
    const date = formatDate(effective);
    issues.push(createIssue({
      code: 'effective_date_window', kind: 'conflict', severity: 'material',
      title: lead < 0 ? 'Requested effective date has already passed' : lead > maximum ? 'Requested effective date is too far ahead' : 'Requested effective date is too soon',
      detail: `Cover is requested from ${date}, ${when}. The guide allows ${minimum} to ${maximum} days after receipt${lead < 0 ? ' and does not offer backdated cover' : ''}.`,
      values: [
        issueValue('Requested effective date', date, effective, fact.sources[0]),
        issueValue('Accepted range', `${formatDate(addDays(received, minimum))} to ${formatDate(addDays(received, maximum))}`, null, null),
      ],
      evidence: fact.sources,
      ruleIds: [rule?.id],
      brokerAsk: lead < 0 ? `The requested effective date of ${date} has already passed. Please confirm the date you need.` : `The requested effective date is ${date}, ${when}. Please confirm this date or send the date you need.`,
    }));
  }
  return issues;
};

export const identityDetectors: Detector[] = [insuredName, effectiveDate];
