/** The numbers inside a guide rule: what each is called, how it is shown, and how typed text is read. */
import { formatMoney, readTypedValue } from '../../../shared/format';

type Kind = 'money' | 'percent' | 'year' | 'count';

interface Param { label: string; kind: Kind }

const PARAM: Record<string, Param> = {
  minimum: { label: 'Minimum', kind: 'money' },
  maximum: { label: 'Maximum', kind: 'money' },
  limit: { label: 'Limit', kind: 'money' },
  occurrence: { label: 'Each occurrence', kind: 'money' },
  aggregate: { label: 'Aggregate', kind: 'money' },
  amount: { label: 'Amount', kind: 'money' },
  percent: { label: 'Percent', kind: 'percent' },
  year: { label: 'Built before', kind: 'year' },
  years: { label: 'Years', kind: 'count' },
  miles: { label: 'Miles from the coast', kind: 'count' },
  count: { label: 'Claims', kind: 'count' },
  days: { label: 'Days', kind: 'count' },
  minimumDays: { label: 'Earliest, in days', kind: 'count' },
  maximumDays: { label: 'Latest, in days', kind: 'count' },
};

const HINT: Record<Kind, string> = {
  money: 'Enter an amount, for example $25,000,000 or 25M.',
  percent: 'Enter a percentage from 0 to 100.',
  year: 'Enter a year, for example 1970.',
  count: 'Enter a whole number.',
};

const paramOf = (name: string): Param => PARAM[name] ?? { label: name, kind: 'count' };

export const paramLabel = (name: string): string => paramOf(name).label;
export const paramHint = (name: string): string => HINT[paramOf(name).kind];
export const isMoney = (name: string): boolean => paramOf(name).kind === 'money';

export function showParam(name: string, value: number): string {
  switch (paramOf(name).kind) {
    case 'money': return formatMoney(value);
    case 'percent': return `${value}%`;
    case 'year': return String(value);
    case 'count': return value.toLocaleString('en-US');
  }
}

/** Null while the text is not such a value. Amounts are whole dollars, so that the figure on screen is exactly the one that is published. */
export function readParam(name: string, typed: string): number | null {
  const { kind } = paramOf(name);
  if (kind === 'year') return /^(?:1[6-9]|20)\d\d$/.test(typed.trim()) ? Number(typed) : null;
  const value = readTypedValue(kind, typed);
  return typeof value === 'number' && (kind === 'percent' || Number.isInteger(value)) ? value : null;
}
