/** Answers questions about one submission from its own evidence, and explains what changed between versions. */
import type { AskResponse } from '../../shared/api';
import type { ChangeSet, Person } from '../../shared/domain';
import { plural } from '../../shared/format';
import { ACTION_LABEL } from '../../shared/workflow';
import { diffAnalyses } from '../analysis';
import { explainModelFailure } from './ai-status';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import { humanActor } from './events';

/** Differences between two versions. When `from` does not exist, because its run failed, the newest one before it is used. */
export async function compareVersions(workspace: WorkspaceContext, id: string, from: number, to: number): Promise<ChangeSet> {
  const file = await workspace.submissions.open(id);
  const versions = file.analyses();
  const later = versions.find((analysis) => analysis.version === to);
  if (!later) throw new ApiError('not_found', `${id} has no version ${to}.`);
  const earlier = versions.findLast((analysis) => analysis.version <= from && analysis.version < to);
  if (!earlier) throw new ApiError('not_found', `${id} has no version before version ${to} to compare with.`);
  return diffAnalyses(earlier, later, { documents: file.documents(), corrections: file.corrections() });
}

export async function ask(workspace: WorkspaceContext, person: Person, id: string, question: string): Promise<AskResponse> {
  const { agents, ai } = workspace.modules;
  const file = await workspace.submissions.open(id);
  const analysis = file.latestAnalysis();
  if (!analysis) throw new ApiError('invalid_request', `${id} has not been prepared yet. Prepare it first, then ask about it.`);
  const versions = file.analyses();
  const about = { documents: file.documents(), corrections: file.corrections() };
  // Every step, because what a broker's reply settled is still a good question after a later correction.
  const steps = versions.slice(1).map((later, index) => describeChanges(diffAnalyses(versions[index]!, later, about)));
  const models = await ai.open({ mode: 'auto', isOutage: () => workspace.state.value.demo.aiOutage });
  const { modelCalls, ...answer } = await agents
    .answerQuestion({
      question,
      analysis,
      previous: versions.at(-2) ?? null,
      documents: file.documents().flatMap((record) => {
        const parsed = file.parsedDocument(record.id);
        return parsed ? [{ record, parsed }] : [];
      }),
      guide: workspace.guides.version(analysis.guideVersion),
      changeSummary: steps.length > 0 ? steps.join('\n\n') : null,
    }, { models })
    .catch((error: unknown) => {
      throw explainModelFailure(error);
    });
  await workspace.submissions.edit(id, humanActor(person), (editor) =>
    editor.record({
      type: 'question.answered',
      summary: answer.answered ? `${person.name} asked: ${question}` : `${person.name} asked a question that the file does not answer: ${question}`,
      data: { question, answered: answer.answered, sources: answer.sources.map((source) => source.id), model: answer.model, analysisVersion: analysis.version },
    }));
  return { ...answer, mode: modelCalls.length > 0 && modelCalls.every((call) => call.mode === 'cached') ? 'cached' : 'live' };
}

/** The change set as sentences, for the model to read. */
function describeChanges(changes: ChangeSet): string {
  const titles = (issues: Array<{ title: string }>) => issues.map((issue) => issue.title).join('; ');
  const { action } = changes;
  return [
    `Version ${changes.toVersion} compared with version ${changes.fromVersion}. ${changes.headline}`,
    `Reason for the new version: ${changes.triggerDetail}`,
    changes.newDocuments.length > 0 && `New documents: ${changes.newDocuments.map((document) => document.filename).join(', ')}.`,
    ...changes.values.map((value) => `${value.label}: ${value.previous ?? 'not provided'} became ${value.updated ?? 'not provided'} (${value.sourceOfChange.label}).`),
    changes.issuesResolved.length > 0 && `${plural(changes.issuesResolved.length, 'item')} settled: ${titles(changes.issuesResolved)}.`,
    changes.issuesOpened.length > 0 && `${plural(changes.issuesOpened.length, 'new item')}: ${titles(changes.issuesOpened)}.`,
    changes.issuesRemaining.length > 0 && `${plural(changes.issuesRemaining.length, 'item')} still open: ${titles(changes.issuesRemaining)}.`,
    action.changed && `Suggested next step: ${action.previous ? ACTION_LABEL[action.previous] : 'none'} became ${action.updated ? ACTION_LABEL[action.updated] : 'none'}.`,
  ].filter(Boolean).join('\n');
}
