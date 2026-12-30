/** Work handed from one person to another. Tasks open and close through what people do on the submission. */
import type { Person, SubmissionSummary, Task, TaskType } from '../../shared/domain';
import { personName, ROLE_LABEL } from '../../shared/people';
import type { WorkspaceContext } from './context';
import { newId } from './ids';
import type { SubmissionEditor } from './submissions';

export type TaskDraft = Pick<Task, 'type' | 'title' | 'detail' | 'assigneeId' | 'assigneeRole' | 'dueAt'>;

export function openTask(file: SubmissionEditor, draft: TaskDraft): Task {
  const task: Task = { ...draft, id: newId('task'), submissionId: file.summary.id, createdBy: file.actor.id, createdAt: file.at, status: 'open', completedAt: null };
  file.put('task', task.id, task);
  file.record({
    type: 'task.created',
    summary: `Task for ${personName(task.assigneeId, `any ${ROLE_LABEL[task.assigneeRole].toLowerCase()}`)}: ${task.title}.`,
    data: { taskId: task.id, type: task.type, assigneeId: task.assigneeId, dueAt: task.dueAt },
  });
  return task;
}

export function closeTasks(file: SubmissionEditor, types: readonly TaskType[], because: string): void {
  for (const task of file.tasks()) {
    if (task.status === 'done' || !types.includes(task.type)) continue;
    file.put('task', task.id, { ...task, status: 'done', completedAt: file.at });
    file.record({ type: 'task.completed', summary: `Task closed: ${task.title}. ${because}`, data: { taskId: task.id, type: task.type } });
  }
}

/** The open tasks of the assistant who had the submission go to the one who has it now, or to all assistants. */
export function handOverTasks(file: SubmissionEditor, from: string | null, to: string | null): void {
  for (const task of file.tasks()) {
    if (task.status === 'done' || task.assigneeRole !== 'assistant' || task.assigneeId !== from) continue;
    file.put('task', task.id, { ...task, assigneeId: to });
    file.record({ type: 'task.reassigned', summary: `Task passed to ${personName(to, 'any assistant')}: ${task.title}.`, data: { taskId: task.id, type: task.type, from, assigneeId: to } });
  }
}

/** Every task in the workspace. Open ones first, the most urgent at the top. */
export function allTasks(workspace: WorkspaceContext): Task[] {
  const own = new Map(workspace.submissions.records('task').map((task) => [task.id, task]));
  const seeded = workspace.digest.tasks.filter((task) => !own.has(task.id));
  const rank = (task: Task) => (task.status === 'open' ? `0${task.dueAt ?? '9'}` : `1${task.createdAt}`);
  return [...own.values(), ...seeded].sort((a, b) => rank(a).localeCompare(rank(b)));
}

const ASSISTANT_TURN: ReadonlyArray<SubmissionSummary['status']> = ['received', 'needs_info', 'awaiting_broker', 'returned', 'failed'];

/** Submissions on which this person has to do something next. */
export function awaiting(person: Person, submissions: SubmissionSummary[], tasks: Task[]): string[] {
  const byTask = tasks
    .filter((task) => task.status === 'open' && (task.assigneeId === person.id || (task.assigneeId === null && task.assigneeRole === person.role)))
    .map((task) => task.submissionId);
  const byStatus = submissions
    .filter((s) => (s.assistantId === person.id && ASSISTANT_TURN.includes(s.status)) || (s.underwriterId === person.id && s.status === 'ready'))
    .map((s) => s.id);
  return [...new Set([...byTask, ...byStatus])];
}
