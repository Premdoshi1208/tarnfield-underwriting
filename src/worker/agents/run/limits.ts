/** Hard limits of one run. No document and no model can make it longer or more expensive than this. */
export const LIMITS = {
  modelCalls: 120,
  /** The same for one question that a person asks. */
  questionCalls: 14,
  /** Requests to models that may be under way at the same time. */
  parallelCalls: 4,
  /** After this many requests in a row without an answer, a run goes on without models instead of waiting for each one. */
  unansweredCalls: 3,
  /** Turns in which the instruction model may call tools. */
  searchTurns: 4,
  guideTurns: 3,
  questionTurns: 2,
  toolCallsPerTurn: 5,
  /** How often verification may send the briefing or the broker request back. */
  repairRounds: 2,
  toolOutputCharacters: 3_000,
  /** Long documents are screened in parts, up to this many. */
  screenedParts: 8,
  screenedPartCharacters: 6_000,
} as const;
