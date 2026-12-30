/**
 * Who may do what, and when.
 *
 * Pure functions shared by the server (which enforces them) and the interface
 * (which explains them). The server is the authority: the interface only uses
 * these to show the right controls and the reason a control is unavailable.
 */
import type { DecisionAvailability, DecisionType, Person, Role, SubmissionStatus, SuggestedAction } from './domain';

export type Permission =
  | 'submission.create'
  | 'submission.assign'
  | 'submission.analyze'
  | 'submission.note'
  | 'fact.correct'
  | 'issue.accept'
  | 'broker.edit'
  | 'broker.approve'
  | 'broker.simulate_reply'
  | 'decision.quote'
  | 'decision.decline'
  | 'decision.refer'
  | 'decision.request_information'
  | 'decision.return_to_assistant'
  | 'policy.sync'
  | 'guide.publish'
  | 'audit.export'
  | 'demo.control';

const PREPARE: Permission[] = [
  'submission.create',
  'submission.assign',
  'submission.analyze',
  'submission.note',
  'fact.correct',
  'issue.accept',
  'broker.edit',
  'broker.approve',
  'broker.simulate_reply',
  'policy.sync',
  'audit.export',
  'demo.control',
];

const UNDERWRITE: Permission[] = [
  ...PREPARE,
  'decision.quote',
  'decision.decline',
  'decision.refer',
  'decision.request_information',
  'decision.return_to_assistant',
];

export const PERMISSIONS: Record<Role, readonly Permission[]> = {
  assistant: PREPARE,
  underwriter: UNDERWRITE,
  // Seniors decide referrals. They do not refer upwards inside this product.
  senior_underwriter: [...UNDERWRITE.filter((p) => p !== 'decision.refer'), 'guide.publish'],
  // Compliance reads everything, exports everything and governs the guide, but never touches a file.
  compliance: ['guide.publish', 'audit.export', 'submission.note', 'demo.control'],
};

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  received: 'New',
  processing: 'Processing',
  needs_info: 'Incomplete',
  awaiting_broker: 'Awaiting broker',
  ready: 'Ready for review',
  referred: 'Referred',
  returned: 'Returned',
  quoted: 'Quoted',
  declined: 'Declined',
  failed: 'Needs manual review',
};

export const DECIDED: readonly SubmissionStatus[] = ['quoted', 'declined'];
export const isDecided = (s: SubmissionStatus) => DECIDED.includes(s);
export const isOpen = (s: SubmissionStatus) => !isDecided(s);

export const TRANSITIONS: Record<SubmissionStatus, readonly SubmissionStatus[]> = {
  received: ['processing'],
  processing: ['needs_info', 'ready', 'failed', 'received'],
  needs_info: ['processing', 'awaiting_broker', 'ready', 'quoted', 'declined', 'referred', 'returned'],
  awaiting_broker: ['processing', 'needs_info', 'ready', 'quoted', 'declined', 'referred', 'returned'],
  ready: ['processing', 'needs_info', 'quoted', 'declined', 'referred', 'returned'],
  referred: ['processing', 'needs_info', 'quoted', 'declined', 'returned'],
  returned: ['processing', 'needs_info', 'awaiting_broker', 'ready'],
  failed: ['processing', 'needs_info', 'returned', 'quoted', 'declined', 'referred'],
  quoted: [],
  declined: [],
};

export function canTransition(from: SubmissionStatus, to: SubmissionStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

export const DECISION_LABEL: Record<DecisionType, string> = {
  quote: 'Proceed to quote',
  decline: 'Decline',
  refer: 'Refer to senior authority',
  request_information: 'Request information',
  return_to_assistant: 'Return to assistant',
};

export const DECISION_PAST: Record<DecisionType, string> = {
  quote: 'Quoted',
  decline: 'Declined',
  refer: 'Referred',
  request_information: 'Information requested',
  return_to_assistant: 'Returned to assistant',
};

export const FINAL_DECISIONS: readonly DecisionType[] = ['quote', 'decline', 'refer'];

export const DECISION_STATUS: Record<DecisionType, SubmissionStatus> = {
  quote: 'quoted',
  decline: 'declined',
  refer: 'referred',
  request_information: 'needs_info',
  return_to_assistant: 'returned',
};

export const ACTION_LABEL: Record<SuggestedAction, string> = {
  quote_review: 'Proceed to quote review',
  consider_referral: 'Consider referral',
  consider_decline: 'Consider decline',
  request_information: 'Request information',
};

/** Which human decision matches each suggestion. Anything else is an override. */
const ACTION_MATCH: Record<SuggestedAction, readonly DecisionType[]> = {
  quote_review: ['quote'],
  consider_referral: ['refer'],
  consider_decline: ['decline'],
  request_information: ['request_information', 'return_to_assistant'],
};

/**
 * True when the person's decision departs from the suggestion.
 * A senior deciding a referral is exercising the authority the suggestion asked for,
 * so quote or decline from a senior is not an override of "consider referral".
 * Asking for more information or returning the file is never an override.
 */
export function isOverride(type: DecisionType, suggestion: SuggestedAction | null, role: Role): boolean {
  if (!suggestion) return false;
  if (type === 'request_information' || type === 'return_to_assistant') return false;
  if (suggestion === 'consider_referral' && role === 'senior_underwriter') return false;
  return !ACTION_MATCH[suggestion].includes(type);
}

export interface DecisionContext {
  status: SubmissionStatus;
  tiv: number | null;
  /** What the appetite guide asks for on this file. Null while there is no analysis. */
  requiredAuthority: Role | null;
  /** A rule of the guide excludes this file. To quote it is to make an exception. */
  isOutsideAppetite: boolean;
  hasAnalysis: boolean;
  isStale: boolean;
  staleReason: string | null;
}

const money = (n: number) => `$${(n / 1_000_000).toFixed(1)}M`;

/** Returns null when allowed, or a sentence explaining why not. */
export function decisionBlockedReason(type: DecisionType, person: Person, ctx: DecisionContext): string | null {
  const permission = `decision.${type}` as Permission;
  if (!can(person.role, permission)) {
    if (person.role === 'senior_underwriter' && type === 'refer') return 'You are the referral authority for this file. Decide it, request information or return it.';
    if (person.role === 'compliance') return 'Compliance has read-only access to underwriting files.';
    return 'Only an underwriter can record this decision.';
  }
  if (isDecided(ctx.status)) return 'This submission already has a final decision.';
  if (ctx.status === 'processing') return 'Preparation is still running.';
  if (ctx.status === 'received' && type !== 'return_to_assistant') return 'This submission has not been prepared yet.';
  if (!canTransition(ctx.status, DECISION_STATUS[type])) return `Not available while the submission is ${STATUS_LABEL[ctx.status].toLowerCase()}.`;
  if (ctx.status === 'referred' && person.role !== 'senior_underwriter') return 'Waiting on senior authority. Only a senior underwriter can act on a referral.';

  if (type === 'quote' || type === 'decline' || type === 'refer') {
    if (ctx.isStale) return ctx.staleReason ?? 'The analysis is out of date. Rerun it before deciding.';
    if (!ctx.hasAnalysis) return 'There is no completed analysis to base a decision on.';
  }
  if (type === 'quote' || type === 'decline') return authorityReason(type, person, ctx);
  return null;
}

/** Only a person with authority over the file ends it. Everyone else refers it. */
function authorityReason(type: 'quote' | 'decline', { role, authorityLimit }: Person, { tiv, requiredAuthority, isOutsideAppetite }: DecisionContext): string | null {
  if (type === 'quote' && tiv === null) return 'Total insured value is unknown, so authority cannot be confirmed.';
  const aboveLimit = tiv !== null && authorityLimit !== null && tiv > authorityLimit;
  if (role === 'senior_underwriter') {
    // Declining is what the guide suggests for a value that nobody here may quote.
    return aboveLimit && type === 'quote' ? `Total insured value of ${money(tiv)} is above senior authority (${money(authorityLimit)}).` : null;
  }
  if (aboveLimit) return `Total insured value of ${money(tiv)} is above your ${money(authorityLimit)} authority. Refer it to a senior underwriter.`;
  if (requiredAuthority === 'senior_underwriter') return 'The appetite guide asks for senior authority on this file. Refer it to a senior underwriter.';
  if (type === 'quote' && isOutsideAppetite) return 'The appetite guide excludes this file. Decline it, or refer it to a senior underwriter for an exception.';
  return null;
}

export const DECISION_ORDER: readonly DecisionType[] = ['quote', 'refer', 'decline', 'request_information', 'return_to_assistant'];

export function decisionAvailability(person: Person, ctx: DecisionContext): DecisionAvailability[] {
  return DECISION_ORDER.map((type) => {
    const reason = decisionBlockedReason(type, person, ctx);
    return { type, allowed: reason === null, reason };
  });
}

export const MIN_REASON_LENGTH = 15;
