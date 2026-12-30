/**
 * Entry point. Finds the visitor's own workspace, keeps abuse out and passes
 * the request on. Everything else happens inside the workspace.
 */
import { Hono, type Context } from 'hono';
import { generateCookie, getCookie } from 'hono/cookie';
import { LIMITS } from '../shared/api';
import type { Env } from './env';
import { sha256 } from './workspace/canonical';
import { ApiError } from './workspace/errors';
import { errorCode, errorOrigin, logEvent } from './workspace/log';
import { CREATE_WORKSPACE, NETWORK, NO_WORKSPACE } from './workspace/workspace';

export { PolicySystem } from './workspace/policy-system';
export { Workspace } from './workspace/workspace';

type Http = Context<{ Bindings: Env }>;

const COOKIE = 'tarnfield_workspace';
const COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;
const MAX_JSON_BYTES = 256 * 1024;
/** Files, the recognized text of scanned pages and the framing between the parts. */
const MAX_UPLOAD_BYTES = LIMITS.maxTotalUploadBytes + 4 * 1024 * 1024;

const app = new Hono<{ Bindings: Env }>();

app.use('/api/*', async (c, next) => {
  await next();
  // An accepted WebSocket has no body or headers of its own to add to.
  if (c.res.status !== 101) c.res = protectedResponse(c.res);
});

app.all('/api/*', async (c) => {
  refuseForeignCaller(c);
  refuseOversizedBody(c);
  const token = getCookie(c, COOKIE);
  if (token && /^[0-9a-f]{32}$/.test(token)) {
    await allowRate(c.env.API_LIMITER, objectId(c, token).toString(), 'Too many requests in a short time. Wait a minute, then try again.');
    const response = await forward(c, token);
    if (!response.headers.has(NO_WORKSPACE)) return response;
  }
  if (c.req.method !== 'GET' || c.req.path !== '/api/bootstrap') throw new ApiError('not_found', 'This demo workspace does not exist or has expired. Reload the page to open a new one.');
  return openNewWorkspace(c);
});

app.notFound(() => new ApiError('not_found', 'This address does not exist.').toResponse());

app.onError((error) => {
  if (error instanceof ApiError) return error.toResponse();
  logEvent('gateway_failed', { code: errorCode(error), at: errorOrigin(error) });
  return new ApiError('internal', 'The workspace could not be reached. Reload the page and try again.').toResponse();
});

export default app;

// ---------------------------------------------------------------------------
// The visitor's workspace
// ---------------------------------------------------------------------------

/** The only key to a workspace: 128 random bits. */
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const objectId = (c: Http, token: string) => c.env.WORKSPACE.idFromName(token);

function forward(c: Http, token: string, isNew = false): Promise<Response> {
  const headers = new Headers(c.req.raw.headers);
  headers.delete('cookie');
  headers.delete(CREATE_WORKSPACE);
  headers.set(NETWORK, networkFingerprint(c));
  if (isNew) headers.set(CREATE_WORKSPACE, '1');
  return c.env.WORKSPACE.get(objectId(c, token)).fetch(new Request(c.req.raw, { headers }));
}

async function openNewWorkspace(c: Http): Promise<Response> {
  await allowRate(c.env.NEW_WORKSPACE_LIMITER, networkFingerprint(c), 'Too many new workspaces were opened from your network. Wait a minute, then reload the page.');
  const token = newToken();
  const answer = await forward(c, token, true);
  const response = new Response(answer.body, answer);
  const isSecure = new URL(c.req.url).protocol === 'https:';
  response.headers.append('set-cookie', generateCookie(COOKIE, token, {
    httpOnly: true,
    path: '/api',
    maxAge: COOKIE_MAX_AGE_S,
    // Partitioned third-party cookies keep the demo working inside a frame on another site. They need https.
    ...(isSecure ? { secure: true, sameSite: 'None', partitioned: true } : { sameSite: 'Lax' }),
  }));
  return response;
}

// ---------------------------------------------------------------------------
// Protection
// ---------------------------------------------------------------------------

function refuseForeignCaller(c: Http): void {
  const origin = c.req.header('origin');
  const isForeign = c.req.header('sec-fetch-site') === 'cross-site' || (origin !== undefined && origin !== new URL(c.req.url).origin);
  const isChange = c.req.method !== 'GET' && c.req.method !== 'HEAD';
  // Browsers let another site send a form here, but never with this header.
  if (isForeign || (isChange && c.req.header('x-tarnfield-client') !== 'web')) throw new ApiError('forbidden', 'This request did not come from the Tarnfield app.');
}

function refuseOversizedBody(c: Http): void {
  const isUpload = c.req.header('content-type')?.startsWith('multipart/form-data') ?? false;
  const length = c.req.header('content-length');
  // Browsers name the length of everything this app sends. Without it, only reading the body would tell how large it is.
  if (length === undefined && c.req.raw.body !== null) throw new ApiError('invalid_request', 'The request does not say how large it is. Send it with a content-length header.');
  if (Number(length ?? 0) <= (isUpload ? MAX_UPLOAD_BYTES : MAX_JSON_BYTES)) return;
  throw new ApiError('invalid_request', isUpload ? `The files are larger than ${LIMITS.maxTotalUploadBytes / 1024 / 1024} MB in total. Attach fewer or smaller files.` : 'The text is too long to be saved. Shorten it and try again.');
}

async function allowRate(limiter: RateLimit, key: string, message: string): Promise<void> {
  const { success } = await limiter.limit({ key });
  if (!success) throw new ApiError('rate_limited', message);
}

/**
 * Tells networks apart without keeping an address. The salt is a keyed hash
 * that only this Worker's namespace can produce, so it needs no configured
 * secret, and the date in it gives the same network a new value every day.
 */
function networkFingerprint(c: Http): string {
  const salt = c.env.WORKSPACE.idFromName('network-fingerprint').toString();
  return sha256(`${salt}|${new Date().toISOString().slice(0, 10)}|${networkOf(c.req.header('cf-connecting-ip') ?? 'local')}`);
}

/** One IPv6 customer usually has a whole /64, the first four of eight groups. "::" stands for as many zero groups as are missing. */
function networkOf(address: string): string {
  if (!address.includes(':')) return address;
  const [before = '', after] = address.split('::');
  const [head, tail] = [before, after ?? ''].map((part) => part.split(':').filter(Boolean)) as [string[], string[]];
  const zeros = after === undefined ? 0 : Math.max(0, 8 - head.length - tail.length);
  return [...head, ...Array<string>(zeros).fill('0'), ...tail].slice(0, 4).join(':');
}

/** Copies the response, because the headers of a response from another object cannot be changed. */
function protectedResponse(response: Response): Response {
  const copy = new Response(response.body, response);
  copy.headers.set('cache-control', 'no-store');
  copy.headers.set('x-content-type-options', 'nosniff');
  copy.headers.set('referrer-policy', 'no-referrer');
  copy.headers.set('cross-origin-resource-policy', 'same-origin');
  copy.headers.set('strict-transport-security', 'max-age=31536000');
  copy.headers.set('x-robots-tag', 'noindex');
  return copy;
}
