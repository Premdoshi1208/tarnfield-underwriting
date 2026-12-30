/** Key values that were read with low confidence, or that documents state differently without a check of their own. */
import type { ClaimRow, Fact, FactKey, Issue, LocationRow } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { compareStatedValue, competingValues } from '../competing-values';
import { locationName, valueRef } from '../exposure';
import { factOf, hasAnswer } from '../facts';
import { describeClaim } from '../losses';
import { formatPercent, joinNames } from '../text';
import type { Detector, Inspection } from './issue';
import { createIssue, documentName, issueValue } from './issue';

/** Facts that a guide check or the briefing depends on. A doubtful phone number is not worth a person's time. */
const KEY_FACTS: readonly FactKey[] = [
  'named_insured', 'effective_date', 'year_established', 'annual_revenue', 'gl_each_occurrence', 'gl_general_aggregate', 'declared_tiv', 'declared_location_count',
  'application_signed_date', 'refrigeration_protection', 'dust_collection', 'liquor_receipts_percent', 'water_damage_remediation', 'declared_losses', 'declared_open_claims',
];

/** These have an issue of their own when documents disagree. */
const COMPARED_ELSEWHERE: ReadonlySet<FactKey> = new Set(['named_insured', 'effective_date']);

/** Rows of a schedule read below this are checked by a person. */
const LOW_CONFIDENCE = 0.65;

/** Extraction marks a value as uncertain when its check was weak and nothing else supports it. */
const isDoubtful = (fact: Fact): boolean => fact.status !== 'corrected' && (fact.status === 'uncertain' || fact.quality === 'low');

/** Found by the layout of a form while no model answered. These are reported together. */
const isUnchecked = (fact: Fact): boolean => fact.status === 'uncertain' && fact.method === 'form_layout' && fact.confidence === null;

const relatedRules = ({ context }: Inspection, key: FactKey): string[] => {
  const checks: Partial<Record<FactKey, string>> = {
    effective_date: 'effective_date_window', year_established: 'years_in_business_below', annual_revenue: 'revenue_outside', gl_each_occurrence: 'gl_limits_over', gl_general_aggregate: 'gl_limits_over',
    declared_tiv: 'tiv_mismatch_over', liquor_receipts_percent: 'liquor_receipts_over', water_damage_remediation: 'water_damage_without_remediation', application_signed_date: 'required_documents',
  };
  return context.guide.rules.filter((rule) => rule.check !== undefined && (rule.check.id === checks[key] || rule.check.params.fact === key)).map((rule) => rule.id);
};

const doubtfulFacts: Detector = (inspection) => KEY_FACTS.flatMap((key): Issue[] => {
  const { file, context } = inspection;
  const fact = factOf(file, key);
  if (fact === null || !hasAnswer(fact)) return [];
  const common = { code: 'low_confidence_value', subject: fact.id, kind: 'uncertain', severity: 'minor', ruleIds: relatedRules(inspection, key), brokerAsk: null } as const;

  const others = COMPARED_ELSEWHERE.has(key) ? [] : competingValues(file, context.texts, fact, ({ value }) => compareStatedValue(fact, value));
  if (others.length > 0) {
    const stated = [{ display: fact.display, value: fact.value, source: fact.sources[0] }, ...others];
    return [createIssue({
      ...common, title: `Documents give different answers for ${fact.label.toLowerCase()}`,
      detail: `${stated.map(({ display, source }) => `${documentName(file, source?.docId)}: ${display}`).join('. ')}. ${fact.display} is used until a person corrects it.`,
      values: stated.map(({ display, value, source }) => issueValue(documentName(file, source?.docId), display, value, source)),
      evidence: stated.map(({ source }) => source),
    })];
  }
  if (!isDoubtful(fact) || isUnchecked(fact)) return [];
  const confidence = fact.confidence === null ? 'It was read' : `It was read with ${formatPercent(fact.confidence * 100)} confidence`;
  return [createIssue({
    ...common, title: `Check ${fact.label.toLowerCase()}: ${fact.display}`,
    detail: `${confidence}${fact.sources[0] ? ` from ${fact.sources[0].filename}` : ''}${fact.confidence === null ? ' from a source that is hard to read' : ''}. Compare it with the document before relying on it.`,
    evidence: fact.sources,
    ...(fact.model !== null && fact.confidence !== null ? { model: fact.model, probability: fact.confidence } : {}),
  })];
});

/** Listing more names than this would hide what the item says. */
const NAMES_LISTED = 4;

const uncheckedFacts: Detector = ({ file }) =>
  byDocument(file.facts.filter(isUnchecked), (fact) => fact.sources[0]?.docId ?? 'application').map(([docId, facts]) => {
    const names = facts.length > NAMES_LISTED ? `the ${facts.length} values from this form` : joinNames(facts.map((fact) => fact.label.toLowerCase()));
    return createIssue({
      code: 'low_confidence_value', subject: docId, kind: 'uncertain', severity: 'minor',
      title: `Check ${plural(facts.length, 'value')} against ${facts[0]!.sources[0]?.filename ?? 'the application'}`,
      detail: `No model has checked ${names}. Each was read from its place next to a printed label. Compare with the document, or run the analysis again.`,
      evidence: facts.map((fact) => fact.sources[0]),
      ruleIds: [], brokerAsk: null,
    });
  });

/** One item per document, so a poor scan does not fill the list. */
function byDocument<Row extends ClaimRow | LocationRow | Fact>(rows: Row[], docIdOf: (row: Row) => string): Array<[string, Row[]]> {
  const documents = new Map<string, Row[]>();
  for (const row of rows) documents.set(docIdOf(row), [...(documents.get(docIdOf(row)) ?? []), row]);
  return [...documents];
}

const doubtfulRows: Detector = ({ file }) => {
  const doubtful = file.locations.filter((location) => location.confidence !== null && location.confidence < LOW_CONFIDENCE);
  return byDocument(doubtful, (location) => valueRef(location)?.docId ?? 'schedule').map(([docId, rows]) => createIssue({
    code: 'low_confidence_value', subject: docId, kind: 'uncertain', severity: 'minor',
    title: `Check ${plural(rows.length, 'schedule row')} against the document`,
    detail: `${joinNames(rows.map((row) => `${locationName(row)} (${formatPercent(row.confidence! * 100)})`))} ${rows.length === 1 ? 'was' : 'were'} read with low confidence. Compare the values with the schedule before relying on the total.`,
    evidence: rows.flatMap((row) => [valueRef(row), row.sources.name]),
    ruleIds: [], brokerAsk: null,
  }));
};

const unverifiedClaims: Detector = ({ losses }) =>
  byDocument(losses.claims.filter((claim) => !claim.verified), (claim) => claim.source.docId).map(([docId, claims]) => createIssue({
    code: 'low_confidence_value', subject: docId, kind: 'uncertain', severity: 'minor',
    title: `Check ${plural(claims.length, 'claim')} against ${claims[0]!.source.filename}`,
    detail: `Not every figure for ${joinNames(claims.map(describeClaim))} could be matched to a printed line. Compare ${claims.length === 1 ? 'it' : 'them'} with the loss run.`,
    evidence: claims.map((claim) => claim.source),
    ruleIds: [], brokerAsk: null,
  }));

export const confidenceDetectors: Detector[] = [doubtfulFacts, uncheckedFacts, doubtfulRows, unverifiedClaims];
