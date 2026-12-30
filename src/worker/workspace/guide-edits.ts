/**
 * Applies an edit to one appetite rule.
 *
 * People read the text and the engine evaluates the parameters, so a version in
 * which the two disagree must never be published. When only a threshold
 * changes, the number in the text is updated with it.
 */
import type { PublishGuideRequest } from '../../shared/api';
import type { GuideRule } from '../../shared/domain';
import { ApiError } from './errors';

type RuleEdit = PublishGuideRequest['edits'][number];
type ParamValue = number | string | string[];

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export function applyRuleEdit(rule: GuideRule, edit: RuleEdit): GuideRule {
  const before = rule.check?.params ?? {};
  const after = { ...before };
  for (const [name, value] of Object.entries(edit.params ?? {})) after[name] = checkedParam(rule, name, before[name], value);

  let text = edit.text ?? rule.text;
  for (const [name, value] of Object.entries(after)) {
    const old = before[name];
    if (typeof value !== 'number' || typeof old !== 'number') continue;
    if (value !== old && text === rule.text) text = replaceNumber(text, old, value);
    if (mentions(rule.text, old) && !mentions(text, value)) {
      throw invalidEdit(rule, `The wording of ${rule.id} does not match its threshold of ${writtenForms(value)[0]}. Change both, so that people and the check use the same number.`);
    }
  }
  const paramsChanged = JSON.stringify(after) !== JSON.stringify(before);
  if (text === rule.text && paramsChanged) throw invalidEdit(rule, `Update the wording of ${rule.id} as well, so that it matches the new threshold.`);
  if (text === rule.text) throw invalidEdit(rule, `${rule.id} has no change to publish.`);
  return { ...rule, text, ...(rule.check ? { check: { ...rule.check, params: after } } : {}) };
}

function checkedParam(rule: GuideRule, name: string, old: ParamValue | undefined, value: ParamValue): ParamValue {
  if (old === undefined) throw invalidEdit(rule, `${rule.id} has no setting called ${name}.`);
  const valid = typeof old === 'number' ? typeof value === 'number' && Number.isFinite(value) && value >= 0
    : Array.isArray(old) ? Array.isArray(value) && value.length > 0
      : typeof value === 'string' && value.length > 0;
  if (!valid) throw invalidEdit(rule, `Enter a valid value for ${name} in ${rule.id}.`);
  return value;
}

/** The ways the guide writes a number, most specific first: "$7.5 million", "$7,500,000", "7,500,000", "7500000", "three". None of them rounds. */
function writtenForms(value: number): string[] {
  const plain = value.toLocaleString('en-US', { maximumFractionDigits: 6 });
  const forms = value >= 1_000_000 ? [`$${(value / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 6 })} million`] : [];
  if (value >= 10_000) forms.push(`$${plain}`);
  forms.push(plain, String(value));
  const word = NUMBER_WORDS[value];
  return [...new Set(word ? [...forms, word] : forms)];
}

const pattern = (form: string) => new RegExp(`(?<![\\d.,$A-Za-z])${form.replace(/[$.]/g, '\\$&')}(?![\\dA-Za-z]|[.,]\\d)`, 'g');
const mentions = (text: string, value: number) => writtenForms(value).some((form) => pattern(form).test(text));

/** Replaces the old number with the new one, written the same way. */
function replaceNumber(text: string, old: number, value: number): string {
  const form = writtenForms(old).find((candidate) => pattern(candidate).test(text));
  if (form === undefined) return text;
  // Only a year is written without a separator.
  if (old >= 1_000 && form === String(old)) return text.replace(pattern(form), String(value));
  const isWord = /^[a-z]+$/.test(form);
  const isMillions = form.endsWith(' million');
  const written = writtenForms(value).find((candidate) => /^[a-z]+$/.test(candidate) === isWord && candidate.endsWith(' million') === isMillions && candidate.startsWith('$') === form.startsWith('$'));
  return text.replace(pattern(form), () => written ?? writtenForms(value)[0]!);
}

const invalidEdit = (rule: GuideRule, message: string) => new ApiError('invalid_request', message, { [rule.id]: message });
