/** What the app needs before it can show its first page. */
import type { BootstrapResponse } from '../../shared/api';
import type { Person } from '../../shared/domain';
import { PEOPLE, PERSONAS } from '../../shared/people';
import { aiStatus } from './ai-status';
import type { WorkspaceContext } from './context';
import { allTasks, awaiting } from './tasks';
import { walkthrough } from './walkthrough';

export const EXPIRES_AFTER_DAYS = 30;

export async function bootstrap(workspace: WorkspaceContext, person: Person): Promise<BootstrapResponse> {
  const { state, platform } = workspace;
  const [ai, policyOutage] = await Promise.all([aiStatus(workspace), workspace.policy.failureMode()]);
  const submissions = workspace.submissions.list();
  const count = (...statuses: string[]) => submissions.filter((submission) => statuses.includes(submission.status)).length;
  return {
    workspace: { id: platform.publicId, createdAt: state.value.createdAt, expiresAfterDays: EXPIRES_AFTER_DAYS },
    persona: person,
    personas: PERSONAS,
    people: PEOPLE,
    guideVersion: workspace.guides.current().version,
    ai,
    demo: { aiOutage: state.value.demo.aiOutage, policyOutage },
    counts: { new: count('received'), myWork: awaiting(person, submissions, allTasks(workspace)).length, review: count('ready', 'referred') },
    walkthrough: walkthrough(workspace, person),
  };
}
