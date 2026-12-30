/** Input and small helpers shared by the sections of the decision report. */
import type { Analysis, AuditEvent, ChainVerification, ClaimRow, Decision, Fact, FactKey, GuideVersion, Person, SubmissionDetail } from '../../../shared/domain';
import { formatMoney } from '../../../shared/format';
import { claimIncurred, locationValue, uniqueClaims } from '../../analysis';
import type { Block, Cell, Flow } from '../pdf/flow';
import { COLOR, CONTENT_WIDTH, STYLE, tinted } from '../pdf/theme';
import type { TextStyle } from '../pdf/theme';

export interface DecisionReportInput {
  detail: SubmissionDetail;
  /** Audit events. Those of other submissions are ignored. */
  events: AuditEvent[];
  chain: ChainVerification;
  /** The guide version the analysis used. */
  guide: GuideVersion;
  generatedAt: string;
  generatedBy: Person;
}

/** Section numbers, so that one section can point to another. */
export const SECTION = {
  submission: 1, exposure: 2, losses: 3, issues: 4, rules: 5, suggestion: 6, decision: 7, evidence: 8, activity: 9, integrity: 10, limitations: 11,
} as const;

/** The latest quote, decline or referral. */
export function latestDecision(decisions: Decision[]): Decision | null {
  return decisions.filter((d) => d.final).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

export function factFor(detail: SubmissionDetail, key: FactKey): Fact | undefined {
  return detail.analysis?.facts.find((fact) => fact.key === key);
}

/** One row per claim, as in the analysis. A claim printed in two loss runs would otherwise be added up twice. */
export const claimsOf = ({ losses }: Analysis): ClaimRow[] => uniqueClaims(losses.claims, losses.periods);

/** How many rows are missing from the totals because no document states their value. */
export const unvalued = (analysis: Analysis): { locations: number; claims: number } => ({
  locations: analysis.locations.filter((location) => locationValue(location) === null).length,
  claims: claimsOf(analysis).filter((claim) => claimIncurred(claim) === null).length,
});

const STATUS_NOTE: Partial<Record<Fact['status'], string>> = {
  corrected: 'corrected',
  uncertain: 'low confidence',
  conflict: 'documents disagree',
};

/** The value as text, with a note when it is not a plain reading. */
export function factText(fact: Fact): string {
  const note = STATUS_NOTE[fact.status];
  return note ? `${fact.display} (${note})` : fact.display;
}

export const muted = (text: string): Block => ({ text, color: COLOR.slate });
export const warning = (text: string): Block => ({ text, font: 'bold', color: COLOR.amber });
export const strong = (text: string): Block => ({ text, font: 'bold' });
export const amount = (value: number | null): Cell => (value === null ? muted('Not stated') : formatMoney(value));

/** Label and text pairs down the page. Pairs without content are left out. */
export function definitions(flow: Flow, rows: Array<[label: string, content: Cell | null]>, options: { style?: TextStyle; labelWidth?: number } = {}): void {
  const { style = STYLE.body, labelWidth = 108 } = options;
  flow.table({
    columns: [{ width: labelWidth }, { width: CONTENT_WIDTH - labelWidth }],
    cellStyle: style,
    keepTogether: true,
    rows: rows.flatMap(([label, content]) => (content === null || content === '' || (Array.isArray(content) && content.length === 0) ? [] : [[fieldLabel(label, style), content]])),
  });
}

export const fieldLabel = (text: string, beside: TextStyle): Block => ({ text, style: { ...STYLE.label, leading: beside.leading } });

/** One item stands alone. Several are numbered. */
export function numbered(items: string[]): Block[] {
  return items.map((text, index) => ({ text, gap: 2, marker: items.length > 1 ? `${index + 1}.` : undefined }));
}

/** Cuts between words, except inside an unusually long one. */
export function shorten(text: string, limit: number): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= limit ? line : `${line.slice(0, limit - 3).replace(/[.,;:]? \S{0,20}$/, '')}...`;
}

export const sentenceList = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** For something the reader must not miss. */
export const ALERT: TextStyle = tinted(STYLE.strong, COLOR.amber);
