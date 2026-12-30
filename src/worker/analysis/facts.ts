/** Typed access to extracted facts. A fact that was not found and a fact that was never looked for both read as null. */
import type { Fact, FactKey } from '../../shared/domain';
import { parseMoney } from '../../shared/format';
import type { CaseFile } from '../contracts';
import { knownFigure } from './amounts';
import { toDay } from './calendar';
import { foldWords, isBlank } from './text';

type WithFacts = Pick<CaseFile, 'facts'>;

export function factOf(file: WithFacts, key: FactKey): Fact | null {
  return file.facts.find((fact) => fact.key === key) ?? null;
}

/** False for a missing value, for a damaged number and for text such as "TBD" that stands in for a value. */
export const hasAnswer = (fact: Fact | null): boolean =>
  fact !== null && fact.value !== null && (typeof fact.value === 'number' ? knownFigure(fact.value) !== null : !isBlank(String(fact.value)));

/** Money, counts and percentages. */
export function numberFact(file: WithFacts, key: FactKey): number | null {
  const value = factOf(file, key)?.value;
  if (typeof value === 'number') return knownFigure(value);
  return typeof value === 'string' ? parseMoney(value) : null;
}

export function dayFact(file: WithFacts, key: FactKey): string | null {
  const value = factOf(file, key)?.value;
  return typeof value === 'string' ? toDay(value) : null;
}

/** Text answers. Placeholders such as "TBD" and "see attached" read as null. */
export function textFact(file: WithFacts, key: FactKey): string | null {
  const value = factOf(file, key)?.value;
  return typeof value === 'string' && !isBlank(value) ? value.trim() : null;
}

export function establishedYear(file: WithFacts): number | null {
  const value = factOf(file, 'year_established')?.value;
  const match = /\b(1[789]\d\d|20\d\d)\b/.exec(String(value ?? ''));
  return match ? Number(match[1]) : null;
}

const NONE_DECLARED = /^(?:no|none|nil|zero|0|n)\b|\bno (?:known |prior |reported |open |other |outstanding )*(?:loss(?:es)?|claims?)\b/;
const SOME_DECLARED = /^(?:yes|y)\b|\d|\b(?:claims?|loss(?:es)?|one|two|three|four|five|several)\b/;

/** Whether an application answers "none" to a loss question. Null when it does not answer. */
export function declaresNone(fact: Fact | null): boolean | null {
  const value = fact?.value ?? null;
  if (value === null) return null;
  if (typeof value === 'boolean') return !value;
  if (typeof value === 'number') return value === 0;
  if (isBlank(value)) return null;
  const words = foldWords(value);
  if (NONE_DECLARED.test(words)) return true;
  return SOME_DECLARED.test(words) ? false : null;
}

const LONGEST_REFUSAL = 6;

/**
 * Whether a protection question has a substantive answer. "No" and "None at present" describe nothing.
 * "No ammonia on site, glycol system with leak detection" does, so only short negative answers are discounted.
 */
export function isDocumented(fact: Fact | null): boolean {
  const value = fact?.value ?? null;
  if (value === null || value === false || value === 0) return false;
  if (typeof value !== 'string') return true;
  if (isBlank(value)) return false;
  const words = foldWords(value).split(' ');
  return !(words.length <= LONGEST_REFUSAL && /^(?:no|none|not|nil|n)$/.test(words[0]!));
}
