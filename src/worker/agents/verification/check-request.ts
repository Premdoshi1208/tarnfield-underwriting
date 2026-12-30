/** Checks a request to the broker: everything is asked, nothing is made up and nothing internal gets out. */
import type { DecisionQuestion, ModelGateway } from '../../contracts';
import type { RequestDraft } from '../broker/draft';
import { yesIn } from '../run/decisions';
import { unsupportedFigures } from './figures';

export interface RequestObjection {
  /** The issue that the item is about, "frame" for subject, opening and closing, or "all" when the whole message is unsuitable. */
  place: string;
  problem: string;
}

/** How Tarnfield judges a file, who decides and what it might do. A word that the request itself needs is allowed. */
const INTERNAL = /\b(?:appetite|authority|underwriting (?:guide|rules)|guide(?:line)?s?|refer(?:ral|red|ring|s)?|declin(?:e|es|ed|ing)|reject(?:ed|ion)?|senior underwriter|risk scor\w*|suggested action|recommendation|AI|artificial intelligence|language model|model|automated|rule|bind(?:ing|er)?|quot(?:e|ed|ing|ation)|premium)\b/gi;

const JUDGED_UNSUITABLE = 0.5;
const JUDGED_ASKED = 0.5;

export interface RequestFacts {
  insured: string;
  effectiveDate: string | null;
}

export async function checkRequest({ subject, intro, items, closing }: RequestDraft, { insured, effectiveDate }: RequestFacts, models: ModelGateway): Promise<RequestObjection[]> {
  const asks = items.map(({ ask }) => ask);
  const needed = [...asks, insured].join('\n').toLowerCase();
  const frame = [subject, intro, closing].join('\n');
  const internalWords = (text: string) => [...new Set([...text.matchAll(INTERNAL)].map(([word]) => word))].filter((word) => !needed.includes(word.toLowerCase()));
  const objections: RequestObjection[] = [];
  const object = (place: string, problems: string[], problem: (list: string) => string) => {
    if (problems.length > 0) objections.push({ place, problem: problem(problems.join(', ')) });
  };

  object('frame', internalWords(frame), (words) => `Subject, intro or closing uses internal language: ${words}.`);
  object('frame', unsupportedFigures(frame, [...asks, insured, effectiveDate ?? '', `${items.length} items`]), (figures) => `Subject, intro or closing states ${figures}, which is in no request.`);
  items.forEach(({ issueId, ask, text }, index) => {
    object(issueId, internalWords(text), (words) => `Item ${index + 1} uses internal language: ${words}.`);
    object(issueId, unsupportedFigures(text, [ask]), (figures) => `Item ${index + 1} states ${figures}, which is not in the request.`);
    object(issueId, unsupportedFigures(ask, [text]), (figures) => `Item ${index + 1} leaves out ${figures}.`);
  });

  const { value } = await models.decide({
    purpose: 'Check the request to the broker',
    state: `Requests:\n${asks.map((ask, index) => `request ${index + 1}: ${ask}`).join('\n')}\n\nEmail:\n${subject}\n${intro}\n${items.map(({ text }, index) => `item ${index + 1}: ${text}`).join('\n')}\n${closing}`,
    questions: {
      reveals: {
        type: 'noul', instructions: 'Does the email tell the broker how the insurer judges this business or what it may decide?',
        criteria: { true: 'It mentions rules, limits, a likely decision, a higher level of approval, or promises a quote or coverage', false: 'It only asks for documents, explanations or confirmations' },
      },
      ...Object.fromEntries(items.map((_item, index): [string, DecisionQuestion] => [`asked_${index + 1}`, { type: 'noul', instructions: `Does item ${index + 1} of the email ask for everything that request ${index + 1} asks for?` }])),
    },
  });
  if ((yesIn(value, 'reveals') ?? 1) >= JUDGED_UNSUITABLE) objections.push({ place: 'all', problem: 'The email tells the broker how the file is judged or promises something.' });
  items.forEach(({ issueId }, index) => {
    if ((yesIn(value, `asked_${index + 1}`) ?? 0) < JUDGED_ASKED) objections.push({ place: issueId, problem: `Item ${index + 1} does not ask for everything in request ${index + 1}.` });
  });
  return objections;
}
