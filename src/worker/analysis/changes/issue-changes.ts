/** Issues that were settled, raised or left open between two versions, each settled one with the reason. */
import type { Analysis, DocClass, FactCorrection, Issue, IssueResolution, LocationField, SourceRef } from '../../../shared/domain';
import { classLabel } from '../occupancy';
import { foldWords, joinNames } from '../text';
import type { ChangeContext } from './change-source';

const LOCATION_VALUES: LocationField[] = ['building', 'contents', 'businessIncome', 'statedTotal'];

/** The facts or schedule cells that answer an issue. Codes ending in "_missing" name their fact. */
const FACTS_FOR: Record<string, string[]> = {
  application_unsigned: ['application_signed_date'],
  effective_date_mismatch: ['effective_date'],
  effective_date_window: ['effective_date'],
  insured_name_mismatch: ['named_insured'],
  tiv_mismatch: ['declared_tiv'],
  location_count_mismatch: ['declared_location_count'],
  loss_declaration_mismatch: ['declared_losses', 'declared_open_claims'],
};

const FIELDS_FOR: Record<string, LocationField[]> = {
  sprinkler_status_missing: ['sprinklers'],
  construction_missing: ['construction'],
  occupancy_missing: ['occupancy'],
  location_value_missing: LOCATION_VALUES,
};

const DOCUMENT_FOR: Record<string, DocClass> = {
  application_missing: 'application', schedule_missing: 'schedule_of_values', schedule_total_error: 'schedule_of_values',
  loss_runs_missing: 'loss_run', loss_runs_incomplete: 'loss_run', loss_run_outdated: 'loss_run', loss_total_mismatch: 'loss_run',
  open_claim: 'loss_run', open_claim_narrative_missing: 'supporting', duplicate_submission: 'supporting',
};

const subjectOf = (issue: Issue): string => issue.id.slice(issue.code.length + 1);
const factsFor = (issue: Issue): string[] => FACTS_FOR[issue.code] ?? (issue.code === 'low_confidence_value' ? [subjectOf(issue)] : [issue.code.replace(/_missing$/, '')]);

function correctionFor(issue: Issue, { corrections }: ChangeContext): FactCorrection | undefined {
  const cells = (FIELDS_FOR[issue.code] ?? []).map((field) => `${subjectOf(issue)}.${field}`);
  // Correcting any insured value on the schedule can also make the totals agree.
  const amounts = issue.code === 'tiv_mismatch' || issue.code === 'schedule_total_error' ? [...corrections.keys()].filter((id) => LOCATION_VALUES.some((field) => id.endsWith(`.${field}`))) : [];
  return [...factsFor(issue), ...cells, ...amounts].map((id) => corrections.get(id)).find((correction) => correction !== undefined);
}

/** Names of the new documents that answer an issue, from the most specific evidence available. */
function answeredBy(issue: Issue, next: Analysis, { arrived }: ChangeContext): string[] {
  const isNew = (ref: SourceRef | undefined): ref is SourceRef => ref !== undefined && arrived.some((document) => document.id === ref.docId);
  const location = next.locations.find((row) => row.id === subjectOf(issue));
  const refs = [
    ...(FIELDS_FOR[issue.code] ?? []).map((field) => location?.sources[field]),
    ...factsFor(issue).flatMap((id) => next.facts.find((fact) => fact.id === id)?.sources ?? []),
  ].filter(isNew);
  if (refs.length > 0) return [refs[0]!.filename];

  const files = arrived.filter((document) => document.kind !== 'email');
  const subject = foldWords(subjectOf(issue));
  const named = subject === '' ? [] : files.filter((document) => ` ${foldWords(document.filename)} `.includes(` ${subject} `));
  if (named.length > 0) return named.map((document) => document.filename);
  const ofType = files.filter((document) => document.classification?.docClass === DOCUMENT_FOR[issue.code]);
  return (ofType.length > 0 ? ofType : arrived).map((document) => document.filename);
}

const FILES_NAMED = 2;

function explain(issue: Issue, next: Analysis, previous: Analysis, context: ChangeContext): IssueResolution {
  const correction = correctionFor(issue, context);
  if (correction) return { how: 'correction', by: correction.by, byName: correction.byName, at: correction.at, note: `${correction.byName} corrected the value to ${correction.newDisplay}. ${correction.reason}`.trim() };

  const settled = { by: null, byName: null, at: next.createdAt } as const;
  if (context.correctionRun !== null) return { ...settled, how: 'correction', note: context.correctionRun };
  const files = answeredBy(issue, next, context);
  if (files.length > 0) return { ...settled, how: 'new_evidence', note: `Answered by ${files.length > FILES_NAMED ? `the ${files.length} new documents` : joinNames(files)}.` };
  if (next.guideVersion !== previous.guideVersion) return { ...settled, how: 'new_evidence', note: `No longer raised under guide version ${next.guideVersion}.` };
  if (issue.code.endsWith('_missing') && issue.ruleIds.length > 0 && next.businessClass && next.businessClass.value !== previous.businessClass?.value && issue.ruleIds.every((id) => next.rules.find((rule) => rule.ruleId === id)?.outcome === 'not_applicable')) {
    return { ...settled, how: 'new_evidence', note: `No longer asked for, because the class of business is now ${classLabel(next.businessClass.value).toLowerCase()}.` };
  }
  return { ...settled, how: 'new_evidence', note: 'No longer found when the documents on file were read again.' };
}

export interface IssueChanges { resolved: Issue[]; opened: Issue[]; remaining: Issue[] }

export function issueChanges(previous: Analysis, next: Analysis, context: ChangeContext): IssueChanges {
  const wasOpen = previous.issues.filter((issue) => issue.status === 'open');
  const isOpen = next.issues.filter((issue) => issue.status === 'open');
  const openIds = new Set(isOpen.map((issue) => issue.id));
  const earlierIds = new Set(wasOpen.map((issue) => issue.id));
  return {
    resolved: wasOpen.filter((issue) => !openIds.has(issue.id)).map((issue): Issue => {
      const current = next.issues.find((candidate) => candidate.id === issue.id);
      return current?.resolution ? current : { ...issue, status: 'resolved', resolution: explain(issue, next, previous, context) };
    }),
    opened: isOpen.filter((issue) => !earlierIds.has(issue.id)),
    remaining: isOpen.filter((issue) => earlierIds.has(issue.id)),
  };
}
