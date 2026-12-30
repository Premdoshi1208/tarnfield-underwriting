import type { ApiErrorBody } from '../../shared/api';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: ApiErrorBody['error']['code'] | 'network' | 'timeout', message: string, readonly fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The workspace answered, and the answer was no. Too many requests at once is a matter of time instead. */
export const isRefusal = (error: unknown): boolean => error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429;

/** Sent with every mutating request. The persona is the acting identity; the server decides what it may do. */
let actingPersona = '';
export function setActingPersona(id: string): void {
  actingPersona = id;
}

interface Options { method?: 'GET' | 'POST' | 'PUT'; json?: unknown; form?: FormData; idempotencyKey?: string; signal?: AbortSignal }

export const UNREACHABLE = 'The workspace could not be reached. Check your connection and try again.';

interface TimeLimit { ms: number; message: string }

/** Files need the most time on a slow line. A change that was not confirmed may still have been saved, and the message has to say so. */
const TIME_LIMITS = {
  read: { ms: 20_000, message: 'The workspace did not answer within 20 seconds. Check your connection and try again.' },
  change: { ms: 60_000, message: 'The workspace did not confirm this within a minute. It may still have been saved, so reload the page before you try again.' },
  upload: { ms: 180_000, message: 'The upload was not confirmed within three minutes. Reload the page to see whether it arrived before you send it again.' },
  download: { ms: 60_000, message: 'The file did not arrive within a minute. Check your connection and try again.' },
} satisfies Record<string, TimeLimit>;

/** The limit covers the whole exchange, so an answer that stops halfway ends in a message too. */
async function within<T>(limit: TimeLimit, signal: AbortSignal | undefined, exchange: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const clock = AbortSignal.timeout(limit.ms);
  try {
    return await exchange(signal ? AbortSignal.any([signal, clock]) : clock);
  } catch (error) {
    if (error instanceof ApiError || signal?.aborted) throw error;
    if (clock.aborted) throw new ApiError(0, 'timeout', limit.message);
    throw new ApiError(0, 'network', UNREACHABLE);
  }
}

async function refusal(res: Response, fallback: string): Promise<ApiError> {
  const error = ((await res.json().catch(() => null)) as ApiErrorBody | null)?.error;
  return new ApiError(res.status, error?.code ?? 'internal', error?.message ?? fallback, error?.fields);
}

function request<T>(path: string, options: Options = {}): Promise<T> {
  const method = options.method ?? (options.json !== undefined || options.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { accept: 'application/json' };
  if (method !== 'GET') headers['x-tarnfield-client'] = 'web';
  if (actingPersona) headers['x-persona'] = actingPersona;
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;
  let body: BodyInit | null = null;
  if (options.form) body = options.form;
  else if (options.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.json);
  }
  const limit = options.form ? TIME_LIMITS.upload : method === 'GET' ? TIME_LIMITS.read : TIME_LIMITS.change;
  return within(limit, options.signal, async (signal) => {
    const res = await fetch(path, { method, headers, body, credentials: 'include', signal });
    if (!res.ok) throw await refusal(res, `The request failed (${res.status}). Try again.`);
    const isJson = res.headers.get('content-type')?.includes('application/json');
    return (isJson ? await res.json() : null) as T;
  });
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, signal ? { signal } : {}),
  post: <T>(path: string, json: unknown = {}, idempotencyKey?: string) => request<T>(path, { method: 'POST', json, ...(idempotencyKey ? { idempotencyKey } : {}) }),
  put: <T>(path: string, json: unknown) => request<T>(path, { method: 'PUT', json }),
  form: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', form }),
};

export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

export const newKey = (): string => crypto.randomUUID();

/** Downloads through fetch so failures show a message instead of a blank tab. */
export async function download(path: string, filename: string): Promise<void> {
  const file = await within(TIME_LIMITS.download, undefined, async (signal) => {
    const res = await fetch(path, { credentials: 'include', headers: actingPersona ? { 'x-persona': actingPersona } : {}, signal });
    if (!res.ok) throw await refusal(res, 'The file could not be created. Try again.');
    return res.blob();
  });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
