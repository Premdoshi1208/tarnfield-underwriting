/** One sentence that says what happened between two versions. */
import type { Analysis, Issue, SuggestedAction } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { ACTION_LABEL } from '../../../shared/workflow';
import type { ChangeContext } from './change-source';
import type { IssueChanges } from './issue-changes';

export interface HeadlineInput {
  previous: Analysis;
  next: Analysis;
  context: ChangeContext;
  issues: IssueChanges;
  valuesChanged: number;
  rulesChanged: number;
}

/** Who or what caused the change, as the start of the sentence. */
function cause({ next, context, issues }: HeadlineInput): string {
  const corrections = [...context.corrections.values()];
  const { arrived } = context;
  if (arrived.length > 0) {
    if (arrived.some((document) => document.source === 'broker_reply')) return "The broker's reply";
    return arrived.length === 1 ? 'The new document' : `The ${arrived.length} new documents`;
  }
  if (next.trigger === 'issue_accepted') {
    const people = new Set(issues.resolved.flatMap((issue) => issue.resolution?.byName ?? []));
    return people.size === 1 ? `${[...people][0]}'s review` : 'Accepting an item';
  }
  if (corrections.length > 0) {
    const people = new Set(corrections.map((correction) => correction.byName));
    const noun = corrections.length === 1 ? 'correction' : `${corrections.length} corrections`;
    return people.size === 1 ? `${[...people][0]}'s ${noun}` : `The ${noun}`;
  }
  if (next.trigger === 'correction') return 'The correction';
  if (next.trigger === 'guide_change') return `Guide version ${next.guideVersion}`;
  return 'Running the preparation again';
}

function settledClause(resolved: Issue[], total: number): string {
  if (resolved.length === 0) return `left ${total === 1 ? 'the open item' : total === 2 ? 'both open items' : `all ${total} open items`} unresolved`;
  const verb = resolved.every((issue) => issue.status === 'accepted') ? 'accepted' : 'resolved';
  return `${verb} ${total === 1 ? 'the only open item' : `${resolved.length} of ${total} open items`}`;
}

const phrase = (action: SuggestedAction): string => ACTION_LABEL[action].toLowerCase();

function suggestionClause(before: SuggestedAction | null, after: SuggestedAction | null, isIncomplete: boolean): string {
  if (after === null) return isIncomplete ? 'there is no suggestion, because the preparation did not finish' : 'there is no suggestion in this version';
  if (before === null) return `the suggestion is now ${phrase(after)}`;
  return before === after ? `the suggestion is still ${phrase(after)}` : `the suggestion moved from ${phrase(before)} to ${phrase(after)}`;
}

export function headline(input: HeadlineInput): string {
  const { previous, next, issues, valuesChanged, rulesChanged } = input;
  const [before, after] = [previous.recommendation?.action ?? null, next.recommendation?.action ?? null];
  const total = issues.resolved.length + issues.remaining.length;
  if (input.context.arrived.length + valuesChanged + rulesChanged + issues.resolved.length + issues.opened.length === 0 && before === after) {
    return `Nothing changed between version ${previous.version} and version ${next.version}.`;
  }

  const effects: string[] = [];
  if (total > 0) effects.push(settledClause(issues.resolved, total));
  if (issues.opened.length > 0) effects.push(`raised ${plural(issues.opened.length, 'new item')}`);
  if (effects.length === 0) effects.push(valuesChanged > 0 ? `changed ${plural(valuesChanged, 'value')}` : 'changed no values');
  return `${cause(input)} ${effects.join(' and ')}${effects.length > 1 ? ',' : ''} and ${suggestionClause(before, after, next.status !== 'complete')}.`;
}
