import { ApiError } from './errors';

/**
 * Writes one structured line. Messages can quote documents or what a person
 * typed, so only ids, codes and positions in the code are ever logged.
 */
export function logEvent(event: string, fields: Record<string, string | number | null>): void {
  console.log(JSON.stringify({ event, ...fields }));
}

export function errorCode(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  return error instanceof Error ? error.name : 'unknown';
}

/** Where an unexpected error came from, for example "decide (decisions.ts:41:9)". Never its message. */
export function errorOrigin(error: unknown): string | null {
  const frame = error instanceof Error ? error.stack?.split('\n').find((line) => /^\s+at /.test(line)) : undefined;
  return frame?.trim().replace(/^at /, '').replace(/\S*\/(?=[^/]+:\d+:\d+)/, '') ?? null;
}
