/** Builds issues in one consistent shape. */
import type { DocClass, FactValue, GuideVersion, Issue, IssueKind, IssueResolution, IssueSeverity, IssueValue, SourceRef } from '../../../shared/domain';
import type { CaseFile } from '../../contracts';
import type { LossReview } from '../case-review';
import type { DocumentText } from '../evidence';
import { uniqueRefs } from '../evidence';
import type { LossCoverage } from '../loss-coverage';
import { capitalize } from '../text';

export interface IssueContext {
  texts: DocumentText[];
  guide: GuideVersion;
  /** The decision model's answer on whether two differing names mean the same insured. */
  nameJudgement?: { sameEntity: boolean; probability: number };
  /** Documents the decision model thinks address an automated reviewer. */
  embeddedInstructions?: Array<{ docId: string; probability: number; ref: SourceRef | null }>;
  /** Issues a person has accepted, by issue id. */
  accepted: Record<string, IssueResolution>;
}

/** Everything a detector may look at. */
export interface Inspection {
  file: CaseFile;
  context: IssueContext;
  losses: LossReview;
  /** What the loss runs cover of the years that this guide version asks for. */
  coverage: LossCoverage;
}

export type Detector = (inspection: Inspection) => Issue[];

interface IssueInput {
  code: string;
  /** Location, claim, document or fact the issue is about, when one code can occur more than once. */
  subject?: string;
  kind: IssueKind;
  severity: IssueSeverity;
  title: string;
  detail: string;
  values?: IssueValue[];
  evidence?: ReadonlyArray<SourceRef | null | undefined>;
  ruleIds: ReadonlyArray<string | null | undefined>;
  brokerAsk: string | null;
  model?: string;
  probability?: number;
}

/** Issue ids travel in URLs, so a subject keeps only characters that are safe there. */
const toSubject = (text: string): string => text.trim().replace(/[^A-Za-z0-9_.@-]+/g, '-').slice(0, 80);

export function createIssue({ subject, evidence = [], ruleIds, values = [], model, probability, ...rest }: IssueInput): Issue {
  return {
    id: subject === undefined ? rest.code : `${rest.code}:${toSubject(subject)}`,
    ...rest,
    values,
    evidence: uniqueRefs(evidence),
    ruleIds: [...new Set(ruleIds.filter((id): id is string => Boolean(id)))],
    status: 'open',
    detectedBy: model === undefined && probability === undefined ? 'deterministic' : 'model',
    ...(model === undefined ? {} : { model }),
    ...(probability === undefined ? {} : { probability }),
  };
}

export function issueValue(label: string, display: string, value: FactValue, source: SourceRef | null | undefined): IssueValue {
  return { label, display, value, source: source ?? null };
}

const STANDARD_NAMES: Partial<Record<DocClass, string>> = { application: 'application', schedule_of_values: 'schedule of values', loss_run: 'loss run' };

export const docClassOf = (file: CaseFile, docId: string | undefined): DocClass | null => file.documents.find((document) => document.id === docId)?.docClass ?? null;

/** "Application" or "Loss run". The file name when there are several of that type, and for every other type. */
export function documentName(file: CaseFile, docId: string | undefined): string {
  const document = file.documents.find((candidate) => candidate.id === docId);
  if (!document) return 'Document';
  const isOnlyOne = file.documents.filter((other) => other.docClass === document.docClass).length === 1;
  const standard = document.docClass === null ? undefined : STANDARD_NAMES[document.docClass];
  return standard !== undefined && isOnlyOne ? capitalize(standard) : document.filename;
}

/** The same name inside a sentence: "the application", "the email from Erik Lindgren" or "Valuation memo.pdf". */
export function theDocument(file: CaseFile, docId: string | undefined): string {
  const name = documentName(file, docId);
  return /\.[a-z0-9]{2,5}$/i.test(name) ? name : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}
