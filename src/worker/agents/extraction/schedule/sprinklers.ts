/** Looks for the answer to a blank sprinkler cell in the letters and emails. */
import type { LocationRow, SourceRef } from '../../../../shared/domain';
import { locationName, parseSprinklers } from '../../../analysis';
import type { DecisionQuestion, ModelGateway } from '../../../contracts';
import { refForSpan } from '../../../documents';
import type { CaseDocument } from '../../case/case-documents';
import { choiceIn } from '../../run/decisions';
import { DOUBTFUL_BELOW } from '../statement';

const STATUS: Record<string, string> = {
  full: 'The whole building has sprinklers',
  partial: 'Only a part of the building has sprinklers',
  none: 'The building has no sprinklers',
  not_stated: 'The text does not say, or refers to another document',
};

interface Sentence {
  document: CaseDocument;
  text: string;
  start: number;
}

const EVERYWHERE = /\b(?:all|every|each|both|throughout)\b/i;

/** Sentences about sprinklers, newest document first. */
const sentencesAboutSprinklers = (documents: CaseDocument[]): Sentence[] => documents
  .filter(({ docClass }) => docClass !== 'schedule_of_values' && docClass !== 'loss_run')
  .toSorted((a, b) => b.record.receivedAt.localeCompare(a.record.receivedAt))
  .flatMap((document) => [...document.parsed.text.matchAll(/[^.!?\n]+[.!?]?/g)]
    .filter(([text]) => /sprinkler/i.test(text))
    .map(({ 0: text, index }) => ({ document, text, start: index })));

function placesOf(row: LocationRow): string[] {
  const words = (row.name ?? '').split(/\s+/).filter((word) => /^[A-Z]/.test(word) && word.length > 3);
  return [row.city, words[0]].filter((place): place is string => Boolean(place)).map((place) => place.toLowerCase());
}

const names = (sentence: string, row: LocationRow): boolean => placesOf(row).some((place) => sentence.toLowerCase().includes(place));

/** Fills blank cells that another document answers. A blank stays a blank when no document names the location. */
export async function confirmSprinklers(rows: LocationRow[], documents: CaseDocument[], models: ModelGateway): Promise<LocationRow[]> {
  const sentences = sentencesAboutSprinklers(documents);
  return Promise.all(rows.map(async (row) => {
    if (row.sprinklers !== null) return row;
    const relevant = sentences.filter(({ text }) => names(text, row) || (EVERYWHERE.test(text) && !rows.some((other) => other !== row && names(text, other))));
    if (relevant.length === 0) return row;
    const about = [locationName(row), row.city].filter(Boolean).join(' in ');
    const question: DecisionQuestion = { type: 'choice', instructions: `What do these sentences say about sprinklers at ${about}?`, criteria: STATUS };
    const { value } = await models.decide({ purpose: `Look for the sprinklers of ${locationName(row)}`, state: relevant.map(({ text }) => text.trim()).join('\n'), questions: { sprinklers: question } });
    const answer = choiceIn(value, 'sprinklers');
    if (!answer || answer.choice === 'not_stated' || answer.probability < DOUBTFUL_BELOW) return row;
    // The words themselves have to say so too, and the sentence that does is the evidence.
    const proof = relevant.find(({ text }) => parseSprinklers(partAbout(text, row)) === answer.choice);
    return proof ? { ...row, sprinklers: answer.choice as LocationRow['sprinklers'], sources: { ...row.sources, sprinklers: sourceOf(proof) } } : row;
  }));
}

/** "Fully sprinklered: Allentown, Newark. Not sprinklered: Edison" is one sentence for each status, so the sentence itself is enough. */
const partAbout = (text: string, row: LocationRow): string => {
  const clauses = text.split(/;|, but |, while /i);
  return clauses.find((clause) => names(clause, row) && /sprinkler/i.test(clause)) ?? text;
};

const sourceOf = ({ document, text, start }: Sentence): SourceRef => refForSpan(document, start, start + text.length);
