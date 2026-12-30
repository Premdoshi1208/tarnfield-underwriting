/** The HTTP layer inside the workspace object: who is asking, what they sent, and how failures are answered. */
import type { Context, ErrorHandler, MiddlewareHandler } from 'hono';
import { routePath } from 'hono/route';
import { z } from 'zod';
import type { Person } from '../../shared/domain';
import { PERSONAS, ROLE_LABEL } from '../../shared/people';
import { can, type Permission } from '../../shared/workflow';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import type { ExportedFile } from './exports';
import { newId } from './ids';
import { errorCode, errorOrigin, logEvent } from './log';
import { PolicySystemError } from './policy-client';
import { jsonOrNull } from './uploads';

export interface HttpEnv {
  Bindings: {
    workspace: WorkspaceContext;
    /** Starts a new generation and returns it. The current one is closed. */
    reset(person: Person): Promise<WorkspaceContext>;
  };
  Variables: { person: Person };
}

export type Http = Context<HttpEnv>;

// ---------------------------------------------------------------------------
// Who is asking
// ---------------------------------------------------------------------------

export function personaById(id: string): Person {
  const person = PERSONAS.find((persona) => persona.id === id);
  if (!person) throw new ApiError('forbidden', 'This person is not one of the demo identities. Reload the page and choose one.');
  return person;
}

/** Every browser tab names the person it acts as. Without a name, it is the person chosen last. */
export const identify: MiddlewareHandler<HttpEnv> = async (c, next) => {
  c.set('person', personaById(c.req.header('x-persona') ?? c.env.workspace.state.value.personaId));
  await next();
};

/** Decisions are missing on purpose: `decide` checks them itself and records every refusal. */
type RoutePermission = Exclude<Permission, `decision.${string}`>;

const ACTIVITY: Record<RoutePermission, string> = {
  'submission.create': 'add submissions',
  'submission.assign': 'assign submissions',
  'submission.analyze': 'start preparation or add documents',
  'submission.note': 'add notes',
  'fact.correct': 'correct values',
  'issue.accept': 'accept open items',
  'broker.edit': 'edit requests to the broker',
  'broker.approve': 'approve requests to the broker',
  'broker.simulate_reply': 'record replies from the broker',
  'policy.sync': 'send records to the policy system',
  'guide.publish': 'publish the appetite guide',
  'audit.export': 'export records',
  'demo.control': 'change the demo controls',
};

export function assertMay(person: Person, permission: RoutePermission): void {
  if (!can(person.role, permission)) {
    throw new ApiError('forbidden', `${person.name} (${ROLE_LABEL[person.role]}) cannot ${ACTIVITY[permission]}. Switch to another person to do this.`);
  }
}

export const requires = (permission: RoutePermission): MiddlewareHandler<HttpEnv> => async (c, next) => {
  assertMay(c.get('person'), permission);
  await next();
};

// ---------------------------------------------------------------------------
// What they sent
// ---------------------------------------------------------------------------

/** Only the client itself can cause the other messages, so they say what a person can do about it. */
const messageFor: z.core.$ZodErrorMap = (issue) =>
  issue.code === 'too_big' && (issue.origin === 'string' || issue.origin === 'array')
    ? `Use at most ${issue.maximum.toLocaleString('en-US')} ${issue.origin === 'string' ? 'characters' : 'entries'}.`
    : 'The request was incomplete. Reload the page and try again.';

export function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value, { error: messageFor });
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const { path, message } of result.error.issues) fields[path.join('.')] ??= message;
  throw new ApiError('invalid_request', [...new Set(Object.values(fields))].join(' '), fields);
}

export async function jsonBody<T>(c: Http, schema: z.ZodType<T>): Promise<T> {
  return checked(schema, jsonOrNull((await c.req.text()) || '{}'));
}

export async function formBody(c: Http): Promise<FormData> {
  try {
    return await c.req.formData();
  } catch {
    throw new ApiError('invalid_request', 'The upload was cut off or is not in the expected format. Try again.');
  }
}

/** An email with the longest text that is accepted fits in here, whatever its characters are. */
const MAX_FORM_TEXT = 256 * 1024;

/** The JSON part of a multipart request. The limit for the whole request leaves room for files, so this part has one of its own. */
export function formPart<T>(form: FormData, name: string, schema: z.ZodType<T>): T {
  const part = form.get(name);
  if (typeof part === 'string' && part.length > MAX_FORM_TEXT) throw new ApiError('invalid_request', 'The text is too long to be saved. Shorten it and try again.');
  return checked(schema, typeof part === 'string' ? jsonOrNull(part) : null);
}

export function idempotencyKey(c: Http): string {
  const key = c.req.header('idempotency-key') ?? '';
  if (!/^[A-Za-z0-9_:.-]{8,200}$/.test(key)) throw new ApiError('invalid_request', 'The confirmation has no identifier, so it could be recorded twice. Reload the page and confirm again.');
  return key;
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

export function fileResponse({ filename, mime, content }: ExportedFile, disposition: 'inline' | 'attachment' = 'attachment'): Response {
  const headers = new Headers({ 'content-type': mime, 'content-disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}` });
  // A file that came from outside must never run as a page of this site. Browsers refuse to show a PDF in a sandbox.
  if (mime !== 'application/pdf') headers.set('content-security-policy', "default-src 'none'; sandbox");
  return new Response(content as BodyInit, { headers });
}

export const answerError: ErrorHandler<HttpEnv> = (error, c) => {
  const place = { workspace: c.env.workspace.platform.publicId, route: `${c.req.method} ${routePath(c, -1)}` };
  if (error instanceof ApiError || error instanceof PolicySystemError) {
    const refusal = error instanceof ApiError ? error : new ApiError('policy_system_unavailable', error.message);
    logEvent('request_refused', { ...place, code: refusal.code });
    return refusal.toResponse();
  }
  const reference = newId('err');
  logEvent('request_failed', { ...place, reference, code: errorCode(error), at: errorOrigin(error) });
  return new ApiError('internal', `Something went wrong, and the action may not be complete. Reload the page and try again. Reference: ${reference}.`).toResponse();
};
