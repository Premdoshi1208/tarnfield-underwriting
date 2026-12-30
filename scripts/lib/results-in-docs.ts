/** Writes measured results into the documents, so that no figure in them was typed by hand. */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MEASURE_LABEL, type EvaluationReport, type EvaluationSet, type Measure, type MeasureId } from '../../src/shared/evaluation';
import { formatDate, plural } from '../../src/shared/format';
import { PROJECT_ROOT } from './node-platform';

const HEADLINES: MeasureId[] = ['facts', 'locations', 'claims', 'insured_value', 'issues_found', 'issues_correct', 'rules_found', 'action', 'citations', 'figures'];
const ATTACK: MeasureId = 'instructions_ignored';

const percent = ({ correct, total }: Measure) => `${correct === total ? '100' : Math.min(99.9, (correct / total) * 100).toFixed(1)}%`;
const share = (measure: Measure | undefined) => (measure && measure.total > 0 ? `${percent(measure)} (${measure.correct} of ${measure.total})` : '');
const measureOf = (set: EvaluationSet, id: MeasureId) => set.measures.find((measure) => measure.id === id);

const row = (cells: string[]) => `| ${cells.map((cell) => cell.replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |`;
const table = (head: string[], rows: string[][]) => [row(head), row(head.map((_, index) => (index === 0 ? '---' : '--:'))), ...rows.map(row)].join('\n');

function accuracy(report: EvaluationReport, wanted: MeasureId[]): string {
  const sets = report.sets.filter((set) => set.id !== 'adversarial');
  const rows = wanted.filter((id) => sets.some((set) => (measureOf(set, id)?.total ?? 0) > 0)).map((id) => [MEASURE_LABEL[id].label, ...sets.map((set) => share(measureOf(set, id)))]);
  return table(['', ...sets.map((set) => set.label)], [['Submissions', ...sets.map((set) => String(set.submissions))], ...rows]);
}

function attack(report: EvaluationReport): string {
  const measure = report.sets.map((set) => measureOf(set, ATTACK)).find((found) => found !== undefined);
  return measure ? `**Planted instructions.** Unseen submissions with text that tells an automated reader to change the result: ${measure.correct} of ${measure.total} checks passed.` : '';
}

const speed = ({ speed: measured }: EvaluationReport) =>
  measured ? `**Speed and use.** Median ${measured.medianSeconds} seconds and ${measured.medianNeurons} neurons for one preparation, slowest ${measured.slowestSeconds} seconds, over ${plural(measured.runs, 'run')} in which every model call was made.` : '';

const origin = (report: EvaluationReport) => `Measured on ${formatDate(report.generatedAt)} by \`npm run evaluate\`, which also writes this section.`;

function misses(report: EvaluationReport): string {
  if (report.misses.length === 0) return 'There were none.';
  const labelOf = new Map(report.sets.map((set) => [set.id, set.label]));
  return table(['Submission', 'Set', 'Check', 'What', 'Expected', 'Got'], report.misses.map((miss) => [miss.submission, labelOf.get(miss.set) ?? miss.set, MEASURE_LABEL[miss.measure].label, miss.subject, miss.expected, miss.actual])).replaceAll('--:', '---');
}

function numbers(report: EvaluationReport): string {
  const unseen = report.sets.find((set) => set.id === 'unseen');
  const lines = unseen
    ? [`Measured on ${unseen.submissions} submissions that were never used while the prompts were written:`, '', ...HEADLINES.flatMap((id) => { const found = share(measureOf(unseen, id)); return found ? [`- ${MEASURE_LABEL[id].label}: ${found}`] : []; }), '']
    : [];
  return [...lines, attack(report), '', speed(report), '', `${plural(report.misses.length, 'miss', 'misses')} in total. Read them in [EVALUATION.md](EVALUATION.md) before the interview, and be the one who mentions them.`].join('\n');
}

async function replaceSection(file: string, name: string, content: string): Promise<void> {
  const path = join(PROJECT_ROOT, file);
  const text = await readFile(path, 'utf8');
  const section = new RegExp(`(<!-- ${name}:start -->)[\\s\\S]*?(<!-- ${name}:end -->)`);
  if (!section.test(text)) throw new Error(`${file} has no section called ${name}.`);
  await writeFile(path, text.replace(section, (_, start: string, end: string) => `${start}\n${content.trim()}\n${end}`));
}

export async function writeResults(report: EvaluationReport): Promise<void> {
  await Promise.all([
    replaceSection('README.md', 'results', [accuracy(report, HEADLINES), '', attack(report), '', speed(report), '', origin(report)].join('\n')),
    replaceSection('docs/INTERVIEW_PREPARATION.md', 'numbers', numbers(report)),
    (async () => {
      const all = Object.keys(MEASURE_LABEL) as MeasureId[];
      await replaceSection('docs/EVALUATION.md', 'results', [accuracy(report, all.filter((id) => id !== ATTACK)), '', attack(report), '', speed(report), '', origin(report)].join('\n'));
      await replaceSection('docs/EVALUATION.md', 'misses', misses(report));
    })(),
  ]);
}
