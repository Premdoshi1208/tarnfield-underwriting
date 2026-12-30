/** Finds texts by meaning and by keyword. Without the embedding model it goes on with keywords. */
import { ModelUnavailableError } from '../../ai';
import { foldWords } from '../../analysis/text';
import type { ModelGateway } from '../../contracts';

export interface SearchText {
  title: string;
  text: string;
  keywords?: string[];
  /** A name such as "PR-01". A query that contains it means this text. */
  id?: string;
}

export interface TextScore {
  score: number;
  semanticScore: number;
  keywordScore: number;
}

export interface TextSearch {
  /** One score for each text, in the same order. */
  scores: TextScore[];
  /** The embedding model. Null when it did not answer. */
  model: string | null;
}

/** The embedding model was trained with these words in front of a query. */
type Task = 'search result' | 'question answering';

const SEMANTIC_WEIGHT = 0.7;
const KEYWORD_WEIGHT = 0.3;
/** A word that is only in the running text says less than one in the title or the keywords. */
const TEXT_WEIGHT = 0.6;

const COMMON_WORDS = new Set('a an and any are can do does for have how if in is it must of on or our that the there to we what when which who with'.split(' '));

/** The vectors of the texts are calculated once and then found again by the words of each text, so only changed texts cost anything. */
export function createTextSearch(name: string, texts: SearchText[], models: ModelGateway, task: Task = 'search result'): (query: string) => Promise<TextSearch> {
  const index = new Map<number, Promise<number[][]>>();
  const readIndex = (dimensions: number) => {
    let cached = index.get(dimensions);
    if (!cached) {
      cached = models.embed({ purpose: `Index ${name}`, texts: texts.map(({ title, text }) => `title: ${title} | text: ${text}`), dimensions }).then(({ value }) => value);
      index.set(dimensions, cached);
    }
    return cached;
  };

  const compare = async (query: string): Promise<{ similarities: number[]; model: string; dimensions: number } | null> => {
    try {
      const asked = await models.embed({ purpose: `Search ${name} for "${query}"`, texts: [`task: ${task} | query: ${query}`] });
      const dimensions = asked.value[0]!.length;
      const vectors = await readIndex(dimensions);
      return { similarities: vectors.map((vector) => cosine(vector, asked.value[0]!)), model: asked.record.model, dimensions };
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
      return null;
    }
  };

  return async (query) => {
    const compared = texts.length === 0 ? null : await compare(query);
    const terms = [...new Set(foldWords(query).split(' '))].filter((word) => word.length > 1 && !COMMON_WORDS.has(word));
    const scores = texts.map((text, position): TextScore => {
      const keywordScore = text.id !== undefined && query.toUpperCase().includes(text.id) ? 1 : keywordMatch(text, terms);
      const semanticScore = Math.max(0, compared?.similarities[position] ?? 0);
      const score = compared === null ? keywordScore : SEMANTIC_WEIGHT * semanticScore + KEYWORD_WEIGHT * keywordScore;
      return { score: rounded(score), semanticScore: rounded(semanticScore), keywordScore: rounded(keywordScore) };
    });
    return { scores, model: compared?.model ?? null };
  };
}

/** Share of the search terms that a text contains. */
function keywordMatch({ title, keywords = [], text }: SearchText, terms: string[]): number {
  const prominent = foldWords([title, ...keywords].join(' ')).split(' ');
  const running = foldWords(text).split(' ');
  const found = terms.map((term): number => (prominent.some((word) => isSameWord(word, term)) ? 1 : running.some((word) => isSameWord(word, term)) ? TEXT_WEIGHT : 0));
  return found.reduce((sum, share) => sum + share, 0) / Math.max(1, terms.length);
}

/** Longer words also match when one continues the other, such as "sprinkler" and "sprinklered". */
const isSameWord = (a: string, b: string): boolean => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));

function cosine(a: number[], b: number[]): number {
  const dot = (left: number[], right: number[]) => left.reduce((sum, value, index) => sum + value * (right[index] ?? 0), 0);
  return dot(a, b) / (Math.sqrt(dot(a, a) * dot(b, b)) || 1);
}

const rounded = (score: number): number => Math.round(score * 1_000) / 1_000;
