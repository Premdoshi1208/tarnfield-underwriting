/** Sections 4 to 7: open questions, the rules that apply, what the software suggested and what a person decided. */
import type { Analysis, CitedStatement, Decision, GuideRule, Issue, RuleFinding, SubmissionDetail } from '../../../shared/domain';
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL, DECISION_LABEL, STATUS_LABEL } from '../../../shared/workflow';
import { locationName } from '../../analysis';
import { ISSUE_KIND_LABEL, RULE_EFFECT_LABEL, RULE_OUTCOME_LABEL, SEVERITY_LABEL, formatInstant } from '../labels';
import type { Block, Cell, Flow } from '../pdf/flow';
import { COLOR, STYLE } from '../pdf/theme';
import { ALERT, SECTION, definitions, latestDecision, muted, numbered, sentenceList, strong, warning } from './context';
import type { DecisionReportInput } from './context';
import { evidenceLine } from './sources';

// ---- Issues ---------------------------------------------------------------------

const SEVERITY_COLOR = { blocking: COLOR.red, material: COLOR.amber, minor: COLOR.slate };
const SEVERITY_ORDER = ['blocking', 'material', 'minor'];
const STATE_ORDER = ['open', 'accepted', 'resolved'];
const RESOLVED_BY = { new_evidence: 'Resolved by new evidence', correction: 'Resolved by a correction', accepted: 'Accepted' };

export function issuesSection(flow: Flow, { detail }: DecisionReportInput): void {
  flow.section(SECTION.issues, 'Issues');
  if (!detail.analysis) {
    flow.text('The file has not been prepared, so it has not been checked.');
    return;
  }
  const issues = [...detail.analysis.issues].sort(
    (a, b) => STATE_ORDER.indexOf(a.status) - STATE_ORDER.indexOf(b.status) || SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || a.title.localeCompare(b.title),
  );
  if (issues.length === 0) {
    flow.text('No issues were found.');
    return;
  }
  const decision = latestDecision(detail.decisions);
  flow.table({
    columns: [{ header: 'Severity', width: 62 }, { header: 'Issue', width: 288 }, { header: 'State', width: 166 }],
    rows: issues.map((issue) => [
      // Colour marks what still needs attention, so settled issues lose it.
      [{ ...strong(SEVERITY_LABEL[issue.severity]), color: issue.status === 'open' ? SEVERITY_COLOR[issue.severity] : COLOR.slate }, { text: ISSUE_KIND_LABEL[issue.kind], style: STYLE.detail }],
      [
        strong(issue.title), { text: issue.detail, gap: 1 },
        { text: issue.values.map((v) => `${v.label}: ${v.display}`).join('. '), style: STYLE.detail, gap: 1 },
        { text: issue.ruleIds.length > 0 ? `Guide ${issue.ruleIds.length === 1 ? 'rule' : 'rules'} ${sentenceList(issue.ruleIds)}` : '', style: STYLE.detail, gap: 1 },
        evidenceLine(issue.evidence),
      ],
      issueState(issue, decision),
    ]),
  });
}

function issueState(issue: Issue, decision: Decision | null): Cell {
  if (issue.status === 'open') {
    const acknowledged = decision?.acknowledgedIssueIds.includes(issue.id) ? `Acknowledged by ${decision.decidedByName} when deciding` : '';
    return [strong('Open'), { text: acknowledged, style: STYLE.detail }];
  }
  const { resolution } = issue;
  if (!resolution) return { ...strong(issue.status === 'accepted' ? 'Accepted' : 'Resolved'), color: COLOR.teal };
  return [
    { ...strong(`${RESOLVED_BY[resolution.how]}${resolution.byName ? ` by ${resolution.byName}` : ''}`), color: COLOR.teal },
    { text: resolution.note, gap: 1 },
    { text: formatInstant(resolution.at), style: STYLE.detail, gap: 1 },
  ];
}

// ---- Rules -----------------------------------------------------------------------

const EFFECT_ORDER = ['decline', 'refer', 'information', 'condition', 'eligible'];
const EFFECT_COLOR = { decline: COLOR.red, refer: COLOR.amber, information: COLOR.amber, condition: COLOR.slate, eligible: COLOR.teal };

export function rulesSection(flow: Flow, { detail, guide }: DecisionReportInput): void {
  flow.section(SECTION.rules, 'Appetite guide');
  const findings = detail.analysis?.rules ?? [];
  const count = (outcome: RuleFinding['outcome']) => findings.filter((f) => f.outcome === outcome).length;
  flow.introduction(
    `${guide.title}, version ${guide.version}, in force from ${formatDate(guide.effectiveFrom)}. ${
      findings.length === 0
        ? 'No rules have been checked for this submission.'
        : `${plural(findings.length, 'rule')} checked. Apply: ${count('triggered')}. Cannot be confirmed: ${count('undetermined')}. Satisfied: ${count('satisfied')}. Not applicable: ${count('not_applicable')}.`
    }`,
  );
  const used = detail.analysis?.guideVersion;
  if (used && used !== guide.version) flow.introduction(`The analysis used guide version ${used}. The wording below is from version ${guide.version}.`, ALERT);

  const text = new Map(guide.rules.map((rule) => [rule.id, rule]));
  const shown = findings
    .filter((f) => f.outcome === 'triggered' || f.outcome === 'undetermined')
    .sort((a, b) => EFFECT_ORDER.indexOf(a.effect) - EFFECT_ORDER.indexOf(b.effect) || a.ruleId.localeCompare(b.ruleId));
  flow.table({
    columns: [{ header: 'Rule', width: 82 }, { header: 'What the guide says', width: 214 }, { header: 'What was found', width: 220 }],
    rows: shown.map((finding) => ruleRow(finding, text.get(finding.ruleId))),
  });
  const quiet = (outcome: RuleFinding['outcome']) => findings.filter((f) => f.outcome === outcome).map((f) => f.ruleId).join(', ');
  if (quiet('satisfied')) flow.text(`Satisfied: ${quiet('satisfied')}.`, STYLE.note);
  if (quiet('not_applicable')) flow.text(`Not applicable: ${quiet('not_applicable')}.`, STYLE.note);
  flow.text(`Guide fingerprint (SHA-256): ${guide.contentHash}`, STYLE.fingerprint);
}

function ruleRow(finding: RuleFinding, rule: GuideRule | undefined): Cell[] {
  const compared = Object.entries(finding.inputs ?? {}).map(([name, value]) => `${name}: ${value}`).join('. ');
  const method = finding.method === 'deterministic' ? 'Checked by calculation' : `Judged by a model${finding.probability === undefined ? '' : `, ${Math.round(finding.probability * 100)}% likely to apply`}`;
  return [
    [strong(finding.ruleId), { text: RULE_EFFECT_LABEL[finding.effect], style: STYLE.label, color: EFFECT_COLOR[finding.effect] }],
    [strong(finding.title), { text: rule?.text ?? 'This rule is not in the guide version supplied for the report.', style: STYLE.detail, gap: 1 }],
    [
      strong(RULE_OUTCOME_LABEL[finding.outcome]), { text: finding.explanation, gap: 1 },
      { text: compared && `${compared}.`, style: STYLE.detail, gap: 1 }, evidenceLine(finding.evidence), { text: `${method}.`, style: STYLE.detail, gap: 1 },
    ],
  ];
}

// ---- Suggestion --------------------------------------------------------------------

export function suggestionSection(flow: Flow, { detail }: DecisionReportInput): void {
  flow.section(SECTION.suggestion, 'AI suggestion', 'Not a decision');
  const { analysis } = detail;
  const recommendation = analysis?.recommendation;
  if (!analysis || !recommendation) {
    flow.text(analysis ? 'Preparation did not produce a suggestion. The evidence is available for manual review.' : 'The file has not been prepared, so there is no suggestion.');
    return;
  }
  flow.introduction(`Software prepared this suggestion from the documents listed in section ${SECTION.evidence}. It carries no authority. A named person decides.`, STYLE.note);
  definitions(flow, [
    ['Suggested next step', [{ text: ACTION_LABEL[recommendation.action], style: STYLE.subsection }, { text: recommendation.summary, gap: 1 }]],
    ['Why', recommendation.rationale.flatMap((statement, index) => cited(statement, index, analysis))],
    ['Authority needed', ROLE_LABEL[recommendation.requiredAuthority]],
    ['Model and guide', ruleCheck(recommendation)],
    ['Follow-up', numbered(recommendation.nextSteps)],
    ['Evidence check', verification(analysis)],
    ['Prepared by', preparedBy(detail, analysis)],
  ]);
}

function cited(statement: CitedStatement, index: number, analysis: Analysis): Block[] {
  const basis = statement.cites.map((cite) => citeLabel(cite, analysis)).join('; ');
  const weak = statement.verification === 'weak' ? ' The evidence supports this only weakly.' : statement.verification === 'unchecked' ? ' Not checked against the evidence.' : '';
  const support = `${basis ? `Based on: ${basis}.` : 'No evidence cited.'}${weak}`;
  return [{ text: statement.text, gap: index === 0 ? 0 : 4 }, weak ? { ...warning(support), style: STYLE.detail } : { text: support, style: STYLE.detail }];
}

const TOTAL_LABEL: Record<string, string> = { tiv: 'total insured value', losses: 'loss statistics' };

/** "F:named_insured" becomes "Named insured". Ids that lead nowhere are shown as they are. */
function citeLabel(cite: string, analysis: Analysis): string {
  const [kind, id] = [cite.slice(0, 1), cite.slice(2)];
  switch (kind) {
    case 'F': return analysis.facts.find((f) => f.id === id)?.label ?? id;
    case 'L': {
      const location = analysis.locations.find((l) => l.id === id);
      return location ? locationName(location) : id;
    }
    case 'C': {
      const claim = analysis.losses.claims.find((c) => c.id === id);
      return !claim ? id : claim.claimNumber ? `claim ${claim.claimNumber}` : 'a claim without a number';
    }
    case 'I': return `issue "${analysis.issues.find((i) => i.id === id)?.title ?? id}"`;
    case 'R': return `rule ${id}`;
    case 'T': return TOTAL_LABEL[id] ?? id;
    default: return cite;
  }
}

function ruleCheck({ action, modelAction, modelAgreed }: NonNullable<Analysis['recommendation']>): string {
  if (modelAction === null) return 'The language model proposed nothing usable. The suggestion comes from the guide rules alone.';
  if (modelAgreed) return 'The language model and the guide rules reached the same suggestion.';
  return `The language model proposed "${ACTION_LABEL[modelAction]}". The guide rules lead to "${ACTION_LABEL[action]}", and the rules take precedence.`;
}

function verification({ verification: report }: Analysis): Cell {
  if (!report) return muted('Not run.');
  const problems = report.checks.filter((check) => check.status === 'fail' || check.status === 'warning');
  const removed = report.statementsRemoved.length;
  return [
    { text: `${report.statementsSupported} of ${plural(report.statementsChecked, 'statement')} supported by the evidence they cite.${removed > 0 ? ` ${plural(removed, 'statement was', 'statements were')} removed because the evidence did not support ${removed === 1 ? 'it' : 'them'}.` : ''}` },
    ...problems.map((check) => ({ ...warning(`${check.label}: ${check.detail}`), gap: 2 })),
  ];
}

function preparedBy({ latestRun }: SubmissionDetail, analysis: Analysis): Block[] {
  const run = latestRun?.analysisVersion === analysis.version ? latestRun : null;
  const models = [...new Set(run?.steps.flatMap((step) => step.modelCalls.map((call) => call.model.split('/').at(-1)!)) ?? [])];
  return [
    { text: `Analysis version ${analysis.version}, ${formatInstant(analysis.createdAt)}, with guide version ${analysis.guideVersion}.` },
    { text: models.length > 0 ? `Models: ${models.join(', ')}.` : '', style: STYLE.detail },
  ];
}

// ---- Decision -----------------------------------------------------------------------

export function decisionSection(flow: Flow, { detail }: DecisionReportInput): void {
  const decision = latestDecision(detail.decisions);
  flow.section(SECTION.decision, 'Human decision', decision ? 'Made by a person' : undefined);
  if (decision) {
    decisionDetail(flow, decision, detail);
  } else {
    flow.text('No final decision recorded', STYLE.outcome);
    flow.text(`Nobody has quoted, declined or referred this submission. Its status is ${STATUS_LABEL[detail.summary.status].toLowerCase()}.`);
  }
  const others = detail.decisions.filter((d) => d !== decision).sort((a, b) => a.at.localeCompare(b.at));
  if (others.length === 0) return;
  flow.subsection(decision ? 'Earlier decisions on this submission' : 'Actions recorded so far');
  flow.table({
    columns: [{ header: 'When (UTC)', width: 84 }, { header: 'Decision', width: 104 }, { header: 'Person', width: 112 }, { header: 'Reason', width: 216 }],
    rows: others.map((d) => [
      formatInstant(d.at, 'short'), strong(DECISION_LABEL[d.type]), `${d.decidedByName}, ${ROLE_LABEL[d.decidedByRole]}`,
      [
        { text: d.reason }, { text: d.overrideReason ? `Departed from the suggestion: ${d.overrideReason}` : '', gap: 2 },
        ...(d.conditions.length > 0 ? [{ text: 'Conditions:', gap: 2 }, ...numbered(d.conditions)] : []),
      ],
    ]),
  });
}

function decisionDetail(flow: Flow, decision: Decision, detail: SubmissionDetail): void {
  const { snapshot } = decision;
  const value = decision.tivAtDecision === null ? 'was not known' : `was ${formatMoney(decision.tivAtDecision)}`;
  const current = detail.analysis?.version ?? snapshot.analysisVersion;
  const superseded = current !== snapshot.analysisVersion;
  const pending = decision.type === 'refer' ? `${detail.summary.status === 'referred' ? 'A senior underwriter has not decided on this referral yet. ' : ''}No quote or decline has been recorded.` : '';
  const issues = snapshot.openIssues.map((issue) => `${issue.title} (${decision.acknowledgedIssueIds.includes(issue.id) ? 'acknowledged' : 'not acknowledged'})`);
  definitions(flow, [
    ['Decision', [{ text: DECISION_LABEL[decision.type], style: STYLE.outcome }, { ...warning(pending), gap: 2 }]],
    ['Decided by', `${decision.decidedByName}, ${ROLE_LABEL[decision.decidedByRole]}`],
    ['When', formatInstant(decision.at)],
    ['Authority', `${decision.authorityLimit === null ? 'No limit is recorded' : `Up to ${formatMoney(decision.authorityLimit)}`}. Total insured value at the time ${value}.`],
    ['Reason', decision.reason],
    ['AI suggestion', againstSuggestion(decision)],
    ['Override reason', decision.disagreedWithSuggestion ? (decision.overrideReason ?? muted('None was recorded')) : null],
    ['Conditions', decision.conditions.length > 0 ? numbered(decision.conditions) : muted('None')],
    ['Open issues', issues.length > 0 ? numbered(issues) : muted('None')],
    ['Rules that applied', snapshot.triggeredRules.length > 0 ? snapshot.triggeredRules.map((rule): Block => ({ text: `${rule.id}: ${rule.title}` })) : muted('None')],
    ['Rules cited', decision.ruleIdsCited.length > 0 ? sentenceList(decision.ruleIdsCited) : muted('None')],
    ['Evidence at the time', [
      { text: `Analysis version ${snapshot.analysisVersion}, guide version ${snapshot.guideVersion}, ${plural(snapshot.documents.length, 'document')}.` },
      { ...warning(superseded ? `This decision was based on analysis version ${snapshot.analysisVersion}. The rest of this report describes version ${current}.` : ''), gap: 1 },
      { text: `Decision ${decision.id}. Snapshot fingerprint (SHA-256): ${snapshot.hash}`, style: STYLE.fingerprint, gap: 1 },
    ]],
    ['Values at the time', superseded ? snapshot.keyFacts.map((fact): Block => ({ text: `${fact.label}: ${fact.display} (${fact.source})` })) : null],
  ]);
}

function againstSuggestion(decision: Decision): Cell {
  const suggestion = decision.suggestionAtDecision;
  if (!suggestion) return 'There was no suggestion to compare with.';
  if (decision.disagreedWithSuggestion) return warning(`The decision departs from the suggestion, which was "${ACTION_LABEL[suggestion]}".`);
  if (suggestion === 'consider_referral' && decision.decidedByRole === 'senior_underwriter') return 'The suggestion was to refer to senior authority. A senior underwriter decided, as it asked.';
  return `The decision is consistent with the suggestion, which was "${ACTION_LABEL[suggestion]}".`;
}
