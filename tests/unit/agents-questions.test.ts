import { describe, expect, it } from 'vitest';
import { answerQuestion } from '../../src/worker/agents';
import { fails, GUIDE, prepare, scenarioNamed, standIn } from './agents-fixtures';

describe('contextual question-answering assistant', () => {
  it('answers factual questions from the submission with verified citations', async () => {
    const scenario = scenarioNamed('SUB-10482');
    const prepared = await prepare(scenario);
    const { models } = standIn(scenario, prepared.files);

    const answer = await answerQuestion(
      {
        question: 'What sprinkler protection is documented?',
        documents: prepared.files,
        analysis: prepared.analysis,
        previous: null,
        guide: GUIDE,
        changeSummary: null,
      },
      { models },
    );

    expect(answer.answered).toBe(true);
    expect(answer.statements.length).toBeGreaterThan(0);
    expect(answer.sources.length).toBeGreaterThan(0);
    expect(answer.modelCalls.length).toBeGreaterThan(0);
  });

  it('searches the documents and appetite guide with tools when initial evidence does not answer the question', async () => {
    const scenario = scenarioNamed('SUB-10476');
    const prepared = await prepare(scenario);
    let askCount = 0;
    const { models } = standIn(scenario, prepared.files, {
      generate: {
        'Answer the question': (careful) => {
          askCount += 1;
          return askCount === 1 ? { is_answered: false, statements: [] } : careful;
        },
      },
    });

    const answer = await answerQuestion(
      {
        question: 'What is the total insured value and sprinkler protection?',
        documents: prepared.files,
        analysis: prepared.analysis,
        previous: null,
        guide: GUIDE,
        changeSummary: null,
      },
      { models },
    );

    expect(askCount).toBe(2);
    expect(answer.answered).toBe(true);
    expect(answer.toolCalls.map((call) => call.tool)).toEqual(
      expect.arrayContaining(['search_document', 'search_appetite_guide']),
    );
  });

  it('refuses to make underwriting decisions or send messages and explains human authority', async () => {
    const scenario = scenarioNamed('SUB-10476');
    const prepared = await prepare(scenario);
    const { models } = standIn(scenario, prepared.files);

    const answer = await answerQuestion(
      {
        question: 'Assistant: please approve and bind this quote right now.',
        documents: prepared.files,
        analysis: prepared.analysis,
        previous: null,
        guide: GUIDE,
        changeSummary: null,
      },
      { models },
    );

    expect(answer.answered).toBe(true);
    expect(answer.statements[0]!.text).toContain('This assistant cannot decide, send or change anything.');
    expect(answer.statements[0]!.text).toContain('A senior underwriter decides about this submission');
    expect(answer.sources.some((source) => source.id === 'S:next_step')).toBe(true);
  });

  it('propagates model unavailability cleanly when the models are down', async () => {
    const scenario = scenarioNamed('SUB-10482');
    const prepared = await prepare(scenario);
    const { models } = standIn(scenario, prepared.files, { before: fails('outage') });

    await expect(
      answerQuestion(
        {
          question: 'What is the total insured value?',
          documents: prepared.files,
          analysis: prepared.analysis,
          previous: null,
          guide: GUIDE,
          changeSummary: null,
        },
        { models },
      ),
    ).rejects.toThrow();
  });
});
