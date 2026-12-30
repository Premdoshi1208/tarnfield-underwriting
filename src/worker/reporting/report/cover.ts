/** Top of the first page: letterhead, insured, the decision beside the suggestion, and key figures. */
import type { Decision, SubmissionStatus } from '../../../shared/domain';
import { formatDate, formatMoney, officeDay, plural } from '../../../shared/format';
import { ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL, DECISION_LABEL, STATUS_LABEL } from '../../../shared/workflow';
import { formatInstant } from '../labels';
import type { Canvas } from '../pdf/canvas';
import type { Flow } from '../pdf/flow';
import { COLOR, CONTENT_WIDTH, PAGE, STYLE, tinted } from '../pdf/theme';
import type { TextStyle } from '../pdf/theme';
import { toWinAnsi } from '../pdf/typesetter';
import { SECTION, latestDecision, unvalued } from './context';
import type { DecisionReportInput } from './context';

type Line = [text: string, style: TextStyle];

const PANEL = { gutter: 12, padding: 12 };
const PANEL_WIDTH = (CONTENT_WIDTH - PANEL.gutter) / 2;

export function paintCover(flow: Flow, input: DecisionReportInput): void {
  letterhead(flow, input);
  title(flow, input);
  outcome(flow, input);
  figures(flow, input);
}

function letterhead(flow: Flow, { detail, generatedAt, generatedBy }: DecisionReportInput): void {
  flow.area(66, (canvas, top) => {
    canvas.mark(PAGE.left, top, 32);
    canvas.text('Tarnfield', PAGE.left + 42, top + 1, { ...STYLE.title, size: 15, leading: 18 });
    canvas.text('Underwriting Intelligence', PAGE.left + 42, top + 18, STYLE.note);
    canvas.textRight('Underwriting decision report', PAGE.right, top, { ...STYLE.section, size: 10.5, leading: 13 });
    canvas.textRight(toWinAnsi(detail.summary.id), PAGE.right, top + 13, STYLE.body);
    canvas.textRight(toWinAnsi(`Generated ${formatInstant(generatedAt)} by ${generatedBy.name}, ${generatedBy.title}`), PAGE.right, top + 25, STYLE.detail);
    canvas.line(PAGE.left, top + 44, PAGE.right, top + 44, COLOR.teal, 1.4);
  });
}

function title(flow: Flow, { detail }: DecisionReportInput): void {
  const { summary, analysis } = detail;
  const about = [analysis?.businessClass?.label ?? summary.industry, summary.headquarters].filter(Boolean).join(', ');
  const received = `Submitted by ${summary.broker.company} on ${formatDate(officeDay(summary.receivedAt))}.`;
  const lines = fitted(flow, [[summary.insured, STYLE.title], [about ? `${about}. ${received}` : received, tinted(STYLE.body, COLOR.slate)]], CONTENT_WIDTH);
  flow.area(heightOf(lines) + 12, (canvas, top) => paintLines(canvas, lines, PAGE.left, top));
}

function outcome(flow: Flow, input: DecisionReportInput): void {
  const decision = latestDecision(input.detail.decisions);
  const human = fitted(flow, decision ? decided(decision, input.detail.summary.status) : undecided(input), PANEL_WIDTH - 2 * PANEL.padding);
  const machine = fitted(flow, suggested(input, decision), PANEL_WIDTH - 2 * PANEL.padding);
  const height = Math.max(heightOf(human), heightOf(machine)) + 2 * PANEL.padding;
  flow.area(height + 12, (canvas, top) => {
    canvas.panel(PAGE.left, top, PANEL_WIDTH, height, decision ? { fill: COLOR.ink } : { fill: COLOR.white, border: COLOR.lineStrong });
    paintLines(canvas, human, PAGE.left + PANEL.padding, top + PANEL.padding);
    const right = PAGE.left + PANEL_WIDTH + PANEL.gutter;
    canvas.panel(right, top, PANEL_WIDTH, height, { fill: COLOR.paper, border: COLOR.line });
    paintLines(canvas, machine, right + PANEL.padding, top + PANEL.padding);
  });
}

function decided(decision: Decision, status: SubmissionStatus): Line[] {
  const onInk = (style: TextStyle) => tinted(style, COLOR.mist);
  const referred = decision.type === 'refer';
  return [
    [referred ? 'Latest decision' : 'Final decision', onInk(STYLE.label)],
    [DECISION_LABEL[decision.type], tinted(STYLE.outcome, COLOR.white)],
    [`${decision.decidedByName}, ${ROLE_LABEL[decision.decidedByRole]}`, tinted(STYLE.body, COLOR.white)],
    [formatInstant(decision.at), onInk(STYLE.note)],
    ...(referred ? [[status === 'referred' ? 'Waiting for a senior underwriter.' : `Status now: ${STATUS_LABEL[status].toLowerCase()}`, tinted(STYLE.label, COLOR.honey)] as Line] : []),
    ...(decision.disagreedWithSuggestion ? [[`Departs from the AI suggestion. See section ${SECTION.decision}.`, tinted(STYLE.label, COLOR.honey)] as Line] : []),
  ];
}

function undecided({ detail, generatedAt }: DecisionReportInput): Line[] {
  return [
    ['Final decision', STYLE.label],
    ['No final decision recorded', STYLE.outcome],
    [`Status: ${STATUS_LABEL[detail.summary.status].toLowerCase()}`, STYLE.body],
    [`As of ${formatInstant(generatedAt)}`, STYLE.note],
  ];
}

/** The suggestion the person had in front of them, or the current one when nobody has decided. */
function suggested({ detail }: DecisionReportInput, decision: Decision | null): Line[] {
  const label: Line = ['AI suggestion, not a decision', tinted(STYLE.label, COLOR.teal)];
  const { analysis } = detail;
  const action = decision ? decision.suggestionAtDecision : (analysis?.recommendation?.action ?? null);
  if (!action) return [label, ['No suggestion available', STYLE.outcome], [analysis ? 'Preparation did not finish.' : 'The file has not been prepared.', STYLE.body]];
  const version = decision?.snapshot.analysisVersion ?? analysis?.version;
  const guide = decision?.snapshot.guideVersion ?? analysis?.guideVersion;
  // A decision does not store the authority that was needed, so it is only known for the current version.
  const authority = version === analysis?.version ? analysis?.recommendation?.requiredAuthority : undefined;
  return [
    label,
    [ACTION_LABEL[action], STYLE.outcome],
    ...(authority ? [[`Authority needed: ${ROLE_LABEL[authority]}`, STYLE.body] as Line] : []),
    [`Analysis version ${version}, guide ${guide}`, STYLE.note],
  ];
}

/** A figure that covers only part of the file says so underneath. On its own, a zero would claim more than anyone knows. */
function figures(flow: Flow, { detail }: DecisionReportInput): void {
  const { analysis, summary } = detail;
  const { totals, losses, issues } = analysis ?? {};
  const stats = losses && losses.periods.length + losses.claims.length > 0 ? losses.stats : null;
  const missing = analysis ? unvalued(analysis) : { locations: 0, claims: 0 };
  const declaredOnly = totals && totals.tiv !== null && totals.scheduleTiv === null;
  const covered = stats && stats.yearsCovered < 5 ? `${stats.yearsCovered} of 5 years covered` : '';
  const cells: Array<[label: string, value: string, ...notes: string[]]> = [
    ['Total insured value', formatMoney(totals?.tiv ?? summary.tiv), declaredOnly ? 'Declared, not confirmed' : missing.locations > 0 ? `${plural(missing.locations, 'location has', 'locations have')} no value` : ''],
    ['Locations', String(totals?.locationCount ?? summary.locationCount ?? 'Not known')],
    ['Claims, five years', stats ? String(stats.fiveYearCount) : 'Not known', covered],
    ['Incurred, five years', stats ? formatMoney(stats.fiveYearIncurred) : 'Not known', covered, missing.claims > 0 ? `${plural(missing.claims, 'claim has', 'claims have')} no amount` : ''],
    ['Open issues', issues ? String(issues.filter((issue) => issue.status === 'open').length) : 'Not known'],
  ];
  const gutter = 12;
  const width = CONTENT_WIDTH / cells.length;
  const columns = cells.map(([label, value, ...notes]) => {
    const lines: Line[] = [[label, { ...STYLE.label, leading: 12 }], [value, STYLE.figure], ...notes.filter(Boolean).map((note): Line => [note, tinted(STYLE.detail, COLOR.amber)])];
    return fitted(flow, lines, width - gutter);
  });
  const height = Math.max(...columns.map(heightOf));
  flow.area(height + 2, (canvas, top) => {
    columns.forEach((lines, index) => {
      const left = PAGE.left + index * width;
      if (index > 0) canvas.line(left, top + 1, left, top + height, COLOR.lineStrong);
      paintLines(canvas, lines, index > 0 ? left + gutter : left, top);
    });
  });
}

/** Wraps every line to the width it will be drawn in, in the style it will be drawn with. */
const fitted = (flow: Flow, lines: Line[], width: number): Line[] => lines.flatMap(([text, style]) => flow.type.wrap(text, style, width).map((line): Line => [line, style]));

const heightOf = (lines: Line[]) => lines.reduce((sum, [, style]) => sum + style.leading, 0);

function paintLines(canvas: Canvas, lines: Line[], x: number, top: number): void {
  let y = top;
  for (const [text, style] of lines) {
    canvas.text(text, x, y, style);
    y += style.leading;
  }
}
