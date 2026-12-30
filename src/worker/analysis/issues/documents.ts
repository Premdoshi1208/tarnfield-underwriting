/** Required documents: supplied, readable and signed. */
import type { DocClass, Issue } from '../../../shared/domain';
import { formatDate } from '../../../shared/format';
import { hasDocument } from '../case-review';
import type { DocumentText } from '../evidence';
import { factOf, hasAnswer } from '../facts';
import { listParam, ruleWithCheck } from '../guide-params';
import { joinNames } from '../text';
import type { Detector, Inspection } from './issue';
import { createIssue } from './issue';

const REQUIRED: Record<string, { code: string; title: string; noun: string }> = {
  application: { code: 'application_missing', title: 'Application is missing', noun: 'application' },
  schedule_of_values: { code: 'schedule_missing', title: 'Schedule of values is missing', noun: 'schedule of values' },
  loss_run: { code: 'loss_runs_missing', title: 'Loss runs are missing', noun: 'carrier loss run' },
};

const KINDS: Array<{ docClass: DocClass | null; one: string; many: string }> = [
  { docClass: 'broker_correspondence', one: 'a broker email', many: 'broker emails' },
  { docClass: 'application', one: 'an application', many: 'applications' },
  { docClass: 'schedule_of_values', one: 'a schedule of values', many: 'schedules of values' },
  { docClass: 'loss_run', one: 'a loss run', many: 'loss runs' },
  { docClass: 'supporting', one: 'a supporting document', many: 'supporting documents' },
  { docClass: 'unrelated', one: 'an unrelated document', many: 'unrelated documents' },
  { docClass: null, one: 'a document of unknown type', many: 'documents of unknown type' },
];

/** "The file holds a broker email and 2 loss runs, but no application." */
function describeFile({ file }: Inspection, missing: string): string {
  const kinds = KINDS.flatMap(({ docClass, one, many }) => {
    const count = file.documents.filter((document) => document.docClass === docClass).length;
    return count === 0 ? [] : [count === 1 ? one : `${count} ${many}`];
  });
  return kinds.length === 0 ? 'No documents are on file.' : `The file holds ${joinNames(kinds)}, but no ${missing}.`;
}

function askFor(docClass: string, { coverage }: Inspection): string {
  if (docClass === 'application') return 'Please send the completed application, signed and dated by the insured.';
  if (docClass === 'schedule_of_values') return 'Please send a schedule of locations with building, contents and business income values for each one.';
  return `Please send carrier loss runs covering ${formatDate(coverage.lookback.from)} to the present, with a current valuation date.`;
}

const LEAST_READABLE_CHARACTERS = 20;
/** The start of a long document is enough to tell. */
const SAMPLE_CHARACTERS = 20_000;

/** Lines, dots and boxes around form fields do not count as text. */
export function isReadable(document: DocumentText): boolean {
  const content = document.text.slice(0, SAMPLE_CHARACTERS).replace(/[\s._\-–—=|*•·]+/g, '');
  const characters = content.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  return characters >= LEAST_READABLE_CHARACTERS && characters / content.length >= 0.5;
}

/** Emails can be a single line, so they are never treated as unreadable. */
const unreadableTexts = ({ context }: Inspection): DocumentText[] =>
  context.texts.filter((document) => document.docClass !== 'broker_correspondence' && !isReadable(document));

/** True when documents of this type are on file but none of them could be read. */
export function onlyUnreadable(inspection: Inspection, docClass: DocClass): boolean {
  const unreadable = new Set(unreadableTexts(inspection).map((document) => document.docId));
  const documents = inspection.file.documents.filter((document) => document.docClass === docClass);
  return documents.length > 0 && documents.every((document) => unreadable.has(document.id));
}

const missingDocuments: Detector = (inspection) => {
  const { file, context } = inspection;
  const rule = ruleWithCheck(context.guide, 'required_documents');
  const unidentified = unreadableTexts(inspection).filter((document) => document.docClass === null || document.docClass === 'unrelated');
  return listParam(rule, 'documents').flatMap((docClass): Issue[] => {
    const required = REQUIRED[docClass];
    if (!required || hasDocument(file, docClass)) return [];
    const possible = unidentified.length > 0 ? ` ${joinNames(unidentified.map((document) => document.filename))} could not be read and may be it.` : '';
    return [createIssue({
      code: required.code, kind: 'missing', severity: 'blocking', title: required.title, detail: `${describeFile(inspection, required.noun)}${possible}`,
      ruleIds: [rule?.id, docClass === 'loss_run' ? ruleWithCheck(context.guide, 'loss_years_below')?.id : null],
      brokerAsk: askFor(docClass, inspection),
    })];
  });
};

const unreadableDocuments: Detector = (inspection) => {
  const rule = ruleWithCheck(inspection.context.guide, 'required_documents');
  return unreadableTexts(inspection).map((document) => {
    const required = document.docClass !== null && listParam(rule, 'documents').includes(document.docClass) ? REQUIRED[document.docClass] : undefined;
    const onlySource = required !== undefined && onlyUnreadable(inspection, document.docClass!);
    return createIssue({
      code: 'unreadable_document', subject: document.docId, kind: 'uncertain', severity: onlySource ? 'blocking' : 'material',
      title: `${document.filename} cannot be read`,
      detail: `No usable text was found in it, so nothing from it has been checked.${onlySource ? ` No other ${required.noun} is on file.` : ''}`,
      ruleIds: [required ? rule?.id : null],
      brokerAsk: `We could not read the copy of ${document.filename} that arrived. Please send a clearer copy or the original file.`,
    });
  });
};

const unsignedApplication: Detector = (inspection) => {
  const { file, context } = inspection;
  const applications = file.documents.filter((document) => document.docClass === 'application');
  const latest = applications[applications.length - 1];
  const signature = factOf(file, 'application_signed_date');
  if (!latest || onlyUnreadable(inspection, 'application') || hasAnswer(signature)) return [];
  return [createIssue({
    code: 'application_unsigned', kind: 'missing', severity: 'material', title: 'Application is not signed',
    detail: `No signature date was found on ${latest.filename}.`,
    evidence: signature?.sources ?? [],
    ruleIds: [ruleWithCheck(context.guide, 'required_documents')?.id],
    brokerAsk: 'Please return the application signed and dated by the insured.',
  })];
};

export const documentDetectors: Detector[] = [missingDocuments, unreadableDocuments, unsignedApplication];
