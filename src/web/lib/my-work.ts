/** Whose turn it is. The rules match the count in the navigation, which the server calculates. Pure functions. */
import type { Person, Role, SubmissionStatus, SubmissionSummary, Task } from '../../shared/domain';
import { isDecided, isOpen } from '../../shared/workflow';
import { sortSubmissions } from './inbox';

export interface WorkGroup {
  id: string;
  title: string;
  description: string;
  rows: SubmissionSummary[];
  action: string;
  tab?: string;
  /** False when the files are with someone else and listed for information only. */
  waiting: boolean;
}

interface GroupRule extends Omit<WorkGroup, 'rows'> {
  limit?: number;
  /** `task` is an open task that this person has on the submission, `mine` says that the submission is assigned to them. */
  holds: (s: SubmissionSummary, task: Task | undefined, mine: boolean) => boolean;
}

const is = (s: SubmissionSummary, ...wanted: SubmissionStatus[]) => wanted.includes(s.status);
const needsSenior = (s: SubmissionSummary) => s.requiredAuthority === 'senior_underwriter';

/** In the order the work should be done. A submission belongs to the first group that holds it. */
const RULES: Record<Role, GroupRule[]> = {
  assistant: [
    { id: 'returned', title: 'Returned to you', description: 'An underwriter needs more before deciding', action: 'Fix', tab: 'decision', waiting: true, holds: (s, task, mine) => task?.type === 'returned' || (mine && is(s, 'returned')) },
    { id: 'settle', title: 'Open items to settle', description: 'Check each item, correct it or ask the broker', action: 'Work on it', tab: 'issues', waiting: true, holds: (s, task, mine) => (mine || task !== undefined) && is(s, 'needs_info', 'failed') },
    { id: 'prepare', title: 'New, not prepared', description: 'Start the agents when you are ready', action: 'Open', waiting: true, holds: (s, _, mine) => mine && is(s, 'received') },
    { id: 'waiting', title: 'Waiting for the broker', description: 'A request was sent and no reply has arrived', action: 'Open', tab: 'broker', waiting: true, holds: (s, task, mine) => task !== undefined || (mine && is(s, 'awaiting_broker')) },
    { id: 'processing', title: 'Being prepared now', description: 'The agents are reading the documents', action: 'Open', waiting: false, holds: (s, _, mine) => mine && is(s, 'processing') },
    { id: 'passed', title: 'With the underwriter', description: 'Prepared and complete', action: 'Open', waiting: false, holds: (s, _, mine) => mine && is(s, 'ready', 'referred') },
  ],
  underwriter: [
    { id: 'decide', title: 'Ready for your decision', description: 'Prepared, and inside your authority', action: 'Review', waiting: true, holds: (s, task, mine) => task !== undefined || (mine && is(s, 'ready') && !needsSenior(s)) },
    { id: 'refer', title: 'Needs senior authority', description: 'Read the briefing, then refer it', action: 'Review', waiting: true, holds: (s, _, mine) => mine && is(s, 'ready') },
    { id: 'referred', title: 'With a senior underwriter', description: 'You referred these', action: 'Open', waiting: false, holds: (s, _, mine) => mine && is(s, 'referred') },
    { id: 'coming', title: 'Still being prepared', description: 'An assistant is completing these', action: 'Open', waiting: false, holds: (s, _, mine) => mine && isOpen(s.status) },
  ],
  senior_underwriter: [
    { id: 'referrals', title: 'Referrals waiting for a decision', description: 'Above standard authority or referred by a guide rule', action: 'Decide', waiting: true, holds: (_, task) => task !== undefined },
    { id: 'own', title: 'Your own files', description: 'Prepared and ready for your decision', action: 'Review', waiting: true, holds: (s, _, mine) => mine && is(s, 'ready') },
    { id: 'soon', title: 'Likely to be referred', description: 'Prepared files that need senior authority', action: 'Read ahead', waiting: false, holds: (s) => is(s, 'ready') && needsSenior(s) },
    { id: 'coming', title: 'Still being prepared', description: 'An assistant is completing these files of yours', action: 'Open', waiting: false, holds: (s, _, mine) => mine && isOpen(s.status) },
  ],
  compliance: [
    { id: 'overrides', title: 'Decisions that departed from the suggestion', description: 'Read the explanation on file', action: 'Read', tab: 'decision', waiting: false, holds: (s) => s.overridden },
    { id: 'decided', title: 'Recent decisions', description: 'Final outcomes with their evidence', action: 'Read', tab: 'decision', waiting: false, limit: 10, holds: (s) => isDecided(s.status) },
  ],
};

export const openTasksOf = (person: Person, tasks: Task[]): Task[] =>
  tasks.filter((t) => t.status === 'open' && (t.assigneeId === person.id || (t.assigneeId === null && t.assigneeRole === person.role)));

/** `tasks` are the open tasks of this person. */
export function workGroups(person: Person, submissions: SubmissionSummary[], tasks: Task[], now: Date): WorkGroup[] {
  const rules = RULES[person.role];
  const taskOn = new Map(tasks.map((task) => [task.submissionId, task]));
  const isMine = (s: SubmissionSummary) => (person.role === 'assistant' ? s.assistantId : s.underwriterId) === person.id;
  const ordered = person.role === 'compliance'
    ? submissions.toSorted((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))
    : sortSubmissions(submissions, 'priority', 'asc', now);
  const placed = ordered.map((s) => ({ s, rule: rules.find((rule) => rule.holds(s, taskOn.get(s.id), isMine(s))) }));
  return rules
    .map((rule) => ({ ...rule, rows: placed.filter((row) => row.rule === rule).map((row) => row.s).slice(0, rule.limit) }))
    .filter((group) => group.rows.length > 0);
}
