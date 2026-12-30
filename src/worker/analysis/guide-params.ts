/** Reads thresholds from a guide version. Published edits can change them, so nothing here assumes a value. */
import type { GuideRule, GuideVersion } from '../../shared/domain';
import { parseMoney } from '../../shared/format';

export function ruleWithCheck(guide: GuideVersion, checkId: string): GuideRule | null {
  return guide.rules.find((rule) => rule.check?.id === checkId) ?? null;
}

const LONGEST_PERIOD_YEARS = 100;

/** A published edit may hold any number. Dates can only be moved by whole years, and by a sensible number of them. */
const isUsable = (name: string, value: number): boolean =>
  Number.isFinite(value) && (name !== 'years' || (Number.isInteger(value) && value >= 1 && value <= LONGEST_PERIOD_YEARS));

/** Null when the parameter is absent or cannot be used. */
export function numberParam(rule: GuideRule | null, name: string): number | null {
  const param = rule?.check?.params[name];
  const value = typeof param === 'string' ? parseMoney(param) : param;
  return typeof value === 'number' && isUsable(name, value) ? value : null;
}

export function listParam(rule: GuideRule | null, name: string): string[] {
  const value = rule?.check?.params[name];
  if (Array.isArray(value)) return value;
  return typeof value === 'string' ? value.split(',').map((item) => item.trim()).filter(Boolean) : [];
}

export function textParam(rule: GuideRule | null, name: string): string | null {
  const value = rule?.check?.params[name];
  return typeof value === 'string' && value !== '' ? value : null;
}
