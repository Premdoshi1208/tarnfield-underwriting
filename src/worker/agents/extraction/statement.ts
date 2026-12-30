/** A value as one document states it. Facts are made from these. */
import type { ExtractionMethod, Fact, FactKey, FactValue, FactValueType, SourceRef } from '../../../shared/domain';
import { formatFactValue } from '../../../shared/format';
import type { CaseDocument } from '../case/case-documents';
import { FACTS } from './fact-catalog';

export interface Statement {
  key: FactKey;
  value: string | number;
  /** Where it is printed. Several places when the value was put together from parts. */
  sources: SourceRef[];
  /** Probability that the document really says this. Null when no model was asked. */
  confidence: number | null;
  method: ExtractionMethod;
  model: string | null;
  /** Set while the parts of one answer are still separate, for example the leak detection of a refrigeration system. */
  part?: string;
  /** Parts that the document does not answer. */
  openParts?: string[];
  /** The same value also stands next to its printed label, so two ways of reading agree. */
  isConfirmed?: boolean;
}

/** Everything that one document states. */
export interface Reading {
  document: CaseDocument;
  statements: Statement[];
}

/** Below this the statement is not used. */
export const REJECTED_BELOW = 0.3;
/** Below this a person has to look at it. */
export const DOUBTFUL_BELOW = 0.65;

/** A value that was read in two ways is only doubtful when the check speaks against it. */
export const isDoubtful = ({ confidence, isConfirmed = false }: Pick<Statement, 'isConfirmed'> & { confidence: number }): boolean => confidence < (isConfirmed ? REJECTED_BELOW : DOUBTFUL_BELOW);

/** A year is a count that nobody writes with a comma. */
export const displayValue = (key: FactKey, value: FactValue): string => (key === 'year_established' && value !== null ? String(value) : formatFactValue(FACTS[key].valueType, value));

const NUMERIC: ReadonlySet<FactValueType> = new Set<FactValueType>(['money', 'count', 'percent']);
export const isNumeric = (key: FactKey): boolean => NUMERIC.has(FACTS[key].valueType);

export const missingFact = (key: FactKey): Fact => ({
  id: key, key, label: FACTS[key].label, group: FACTS[key].group, valueType: FACTS[key].valueType, value: null, display: displayValue(key, null), status: 'missing',
  confidence: null, quality: 'high', sources: [], alternates: [], method: 'extraction_model', model: null,
});
