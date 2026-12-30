/** The case as the agents build it up, one after another. Tools read it at the moment they are used. */
import type { DocClass, GuideVersion, Issue, RuleFinding } from '../../../shared/domain';
import type { IssueContext } from '../../analysis';
import type { CaseFile } from '../../contracts';
import type { EvidenceItem } from './evidence';
import { evidenceItems } from './evidence';

export interface CaseState {
  file: CaseFile;
  context: IssueContext;
  /**
   * Classes of documents that could not be read completely. Nothing is called missing that may be in them.
   * All classes, also "unrelated", when no model could say which document is which.
   */
  unread: ReadonlySet<DocClass>;
  /** How likely it is that the buildings do not fit the business, where the decision model was asked. */
  occupancyDoubt: { probability: number; model: string } | null;
  issues: Issue[];
  rules: RuleFinding[];
}

export const evidenceOf = ({ file, issues, rules }: CaseState, guide: GuideVersion): EvidenceItem[] => evidenceItems({ file, issues, rules, guide });
