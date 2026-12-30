/** Everyday handling of submissions: preparing, assigning and annotating them, one at a time or several at once. */
import type { BulkRequest } from '../../shared/api';
import type { AgentRun, Person, Role, RunMode, SubmissionSummary } from '../../shared/domain';
import { personById, personName } from '../../shared/people';
import { isDecided } from '../../shared/workflow';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import { humanActor } from './events';
import { newId } from './ids';
import { handOverTasks } from './tasks';

export async function prepare(workspace: WorkspaceContext, person: Person, id: string, mode: RunMode): Promise<AgentRun> {
  return workspace.submissions.edit(id, humanActor(person), (file) => {
    const analysis = file.latestAnalysis();
    const guide = workspace.guides.current().version;
    if (!analysis) return workspace.runs.enqueue(file, { trigger: 'initial', triggerDetail: `First preparation, started by ${person.name}.`, mode });
    if (analysis.guideVersion !== guide) {
      return workspace.runs.enqueue(file, { trigger: 'guide_change', triggerDetail: `Appetite guide ${guide} replaced ${analysis.guideVersion}. Started by ${person.name}.`, mode });
    }
    return workspace.runs.enqueue(file, { trigger: 'rerun', triggerDetail: `Run again by ${person.name}.`, mode });
  });
}

export interface Assignment {
  /** Left out to keep the current person, null to remove them. */
  assistantId?: string | null | undefined;
  underwriterId?: string | null | undefined;
}

const ASSIGNABLE: Record<keyof Assignment, { roles: Role[]; label: string }> = {
  assistantId: { roles: ['assistant'], label: 'assistant' },
  underwriterId: { roles: ['underwriter', 'senior_underwriter'], label: 'underwriter' },
};

export async function assign(workspace: WorkspaceContext, person: Person, id: string, assignment: Assignment): Promise<void> {
  assertAssignable(assignment);
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    assertUndecided([file.summary]);
    for (const field of Object.keys(ASSIGNABLE) as Array<keyof Assignment>) {
      const next = assignment[field];
      const current = file.summary[field];
      if (next === undefined || next === current) continue;
      file.update({ [field]: next });
      const { label } = ASSIGNABLE[field];
      file.record({
        type: 'submission.assigned',
        summary: next ? `${personName(next)} assigned as ${label}.` : `${personName(current)} removed as ${label}.`,
        data: { role: label, from: current, to: next },
      });
      if (field === 'assistantId') handOverTasks(file, current, next);
    }
  });
}

function assertAssignable(assignment: Assignment): void {
  for (const [field, { roles, label }] of Object.entries(ASSIGNABLE) as Array<[keyof Assignment, (typeof ASSIGNABLE)[keyof Assignment]]>) {
    const id = assignment[field];
    const role = personById(id)?.role;
    if (id && (!role || !roles.includes(role))) throw new ApiError('invalid_request', `This person cannot be assigned as ${label}. Choose someone else.`, { [field]: `Not an ${label}.` });
  }
}

export async function addNote(workspace: WorkspaceContext, person: Person, id: string, text: string): Promise<void> {
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    const note = { id: newId('note'), submissionId: id, by: person.id, byName: person.name, at: file.at, text };
    file.put('note', note.id, note);
    file.record({ type: 'note.added', summary: `${person.name} added a note.`, data: { noteId: note.id, text } });
  });
}

/** Checks the whole selection first, so that it is changed completely or not at all. */
export async function applyToMany(workspace: WorkspaceContext, person: Person, { ids, action }: BulkRequest): Promise<void> {
  const selection = [...new Set(ids)];
  assertUndecided(selection.map((id) => workspace.submissions.summary(id)));
  if (action.type === 'assign') assertAssignable(action);
  for (const id of selection) {
    if (action.type === 'assign') await assign(workspace, person, id, action);
    else await prepare(workspace, person, id, 'auto');
  }
}

function assertUndecided(submissions: SubmissionSummary[]): void {
  const decided = submissions.filter((submission) => isDecided(submission.status)).map((submission) => submission.id);
  if (decided.length === 0) return;
  throw new ApiError('invalid_transition', decided.length === 1
    ? `${decided[0]} already has a final decision, so it can no longer change.`
    : `${decided.join(', ')} already have a final decision. Take them out of the selection and try again.`);
}
