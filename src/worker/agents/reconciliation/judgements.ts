/** Two questions about a file that code cannot answer. */
import type { Issue } from '../../../shared/domain';
import type { DecisionQuestion, ModelGateway } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import { DOC_CLASS_NAME } from '../case/case-documents';
import type { CaseState } from '../case/case-state';
import { describeOperations } from '../case/operations';
import { yesIn } from '../run/decisions';
import { oneLine } from '../run/prompt';

/** From here up two names count as one business, and nobody has to ask the broker. */
const SAME = 0.7;
const LINES_PER_NAME = 3;

/** Where the documents mention a name, which often says how it relates to the other one. */
function mentionsOf(name: string, documents: CaseDocument[]): string[] {
  const lines = documents.flatMap(({ parsed, docClass, alias }) => parsed.text.split('\n').filter((line) => line.toLowerCase().includes(name.toLowerCase())).slice(0, 1).map((line) => `${alias} ${docClass ? DOC_CLASS_NAME[docClass] : 'document'}: ${oneLine(line)}`));
  return lines.slice(0, LINES_PER_NAME);
}

/** Whether the names in a mismatch are only different ways to write one business. */
export async function judgeNames({ values }: Issue, documents: CaseDocument[], models: ModelGateway): Promise<{ sameEntity: boolean; probability: number }> {
  const [used = '', ...others] = values.map(({ display }) => display);
  const questions = Object.fromEntries(others.map((other, index): [string, DecisionQuestion] => [`name_${index + 1}`, {
    type: 'noul',
    instructions: `Are "${used}" and "${other}" two names of the same company?`,
    criteria: { true: 'One is a short form, a trade name or another spelling of the other', false: 'They are different companies, for example an owner, a parent or a landlord and the business itself' },
  }]));
  const { value } = await models.decide({ purpose: `Compare the names ${[used, ...others].join(' and ')}`, state: [used, ...others].flatMap((name) => mentionsOf(name, documents)).join('\n'), questions });
  const lowest = Math.min(...Object.keys(questions).map((id) => yesIn(value, id) ?? 0));
  return { sameEntity: lowest >= SAME, probability: lowest >= SAME ? lowest : 1 - lowest };
}

/** How likely it is that the schedule describes the buildings of another business. */
export async function judgeOccupancies({ file }: CaseState, documents: CaseDocument[], models: ModelGateway): Promise<CaseState['occupancyDoubt']> {
  const { value, record } = await models.decide({
    purpose: 'Compare the buildings with the described operations',
    state: describeOperations(file, documents),
    questions: {
      contradiction: {
        type: 'noul',
        instructions: 'Does the use of the buildings contradict the description of operations?',
        criteria: { true: 'A building is used for another kind of business that the description does not mention', false: 'Every use can belong to the described business, also offices, storage, shops and other side activities' },
      },
    },
  });
  return { probability: yesIn(value, 'contradiction') ?? 0, model: record.model };
}
