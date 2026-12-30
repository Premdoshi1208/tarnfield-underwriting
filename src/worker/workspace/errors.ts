import type { ApiErrorBody } from '../../shared/api';

export type ApiErrorCode = ApiErrorBody['error']['code'];

const HTTP_STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  forbidden: 403,
  authority_exceeded: 403,
  not_found: 404,
  conflict: 409,
  stale_analysis: 409,
  invalid_transition: 409,
  unsupported_file: 415,
  override_required: 422,
  rate_limited: 429,
  budget_exhausted: 429,
  internal: 500,
  ai_unavailable: 503,
  policy_system_unavailable: 503,
};

/** An expected failure. The message is written for the person who will read it. */
export class ApiError extends Error {
  readonly status: number;

  constructor(readonly code: ApiErrorCode, message: string, readonly fields?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = HTTP_STATUS[code];
  }

  toResponse(): Response {
    const body: ApiErrorBody = { error: { code: this.code, message: this.message, ...(this.fields ? { fields: this.fields } : {}) } };
    return Response.json(body, { status: this.status });
  }
}
