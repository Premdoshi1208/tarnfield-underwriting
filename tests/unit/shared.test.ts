/** Values, dates and permissions that the server and the interface share. */
import { describe, expect, it } from 'vitest';
import type { DecisionType, Person, Role } from '../../src/shared/domain';
import {
  addBusinessDays, businessDaysBetween, formatCompactMoney, formatDate, formatFactValue, formatMoney, officeDay, parseDate, parseFactValue, parseMoney, readTypedValue,
} from '../../src/shared/format';
import { PEOPLE } from '../../src/shared/people';
import { can, canTransition, DECISION_ORDER, decisionBlockedReason, isOverride } from '../../src/shared/workflow';

const person = (role: Role): Person => PEOPLE.find((p) => p.role === role)!;
const READY = { status: 'ready' as const, tiv: 18_400_000, requiredAuthority: 'underwriter' as const, isOutsideAppetite: false, hasAnalysis: true, isStale: false, staleReason: null };

describe('money', () => {
  it('is read the way people write it', () => {
    expect(['$18,400,000', '18.4 million', '$18.4M', 'USD 950k', '($1,200.50)', '0'].map(parseMoney)).toEqual([18_400_000, 18_400_000, 18_400_000, 950_000, -1200.5, 0]);
    expect(['34.1 mil', '34.1mil', '2.5 mm', '1.2 thousand'].map(parseMoney)).toEqual([34_100_000, 34_100_000, 2_500_000, 1_200]);
    expect(['', 'none', null].map(parseMoney)).toEqual([null, null, null]);
  });

  it('is read quickly, however the text is written', () => {
    const started = performance.now();
    for (const text of [`${' '.repeat(200_000)}x`, `(${'- '.repeat(50_000)}`, '1,111'.repeat(40_000), `$${' '.repeat(100_000)}-`]) parseMoney(text);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('is written without rounding an amount away', () => {
    expect(formatMoney(18_400_000)).toBe('$18,400,000');
    expect([18_400_000, 950_000, 999_600, 0, -1_250_000].map(formatCompactMoney)).toEqual(['$18.4M', '$950K', '$1.0M', '$0', '-$1.3M']);
    expect([formatMoney(null), formatCompactMoney(undefined)]).toEqual(['Not provided', 'n/a']);
  });
});

describe('dates', () => {
  it('are read in US order and refused when they do not exist', () => {
    expect(['03/01/2027', '3-1-27', 'March 1, 2027', '1 Mar 2027', '2027-03-01'].map(parseDate)).toEqual(Array(5).fill('2027-03-01'));
    expect(['02/30/2027', '13/01/2027', 'soon'].map(parseDate)).toEqual([null, null, null]);
    expect(formatDate('2027-03-01')).toBe('March 1, 2027');
  });

  it('skip weekends when a deadline is counted', () => {
    const friday = new Date('2027-01-08T15:00:00Z');
    expect(addBusinessDays(friday, 1).toISOString()).toBe('2027-01-11T15:00:00.000Z');
    expect(addBusinessDays(friday, -5).toISOString()).toBe('2027-01-01T15:00:00.000Z');
    expect(businessDaysBetween(friday, new Date('2027-01-11T15:00:00Z'))).toBeCloseTo(1);
  });

  it('follow the calendar of the office, wherever the reader is', () => {
    // Friday evening in New York is already Saturday in UTC.
    const fridayEvening = new Date('2027-01-09T01:30:00Z');
    expect(officeDay(fridayEvening.toISOString())).toBe('2027-01-08');
    expect(addBusinessDays(fridayEvening, 1).toISOString()).toBe('2027-01-12T01:30:00.000Z');
    expect(businessDaysBetween(fridayEvening, new Date('2027-01-12T01:30:00Z'))).toBeCloseTo(1);
    // The clocks go forward on March 14, 2027. The deadline keeps its time of day.
    expect(addBusinessDays(new Date('2027-03-12T15:00:00Z'), 1).toISOString()).toBe('2027-03-15T14:00:00.000Z');
  });
});

it('typed values survive being written and read again', () => {
  expect(formatFactValue('boolean', false)).toBe('No');
  expect(formatFactValue('money', null)).toBe('Not provided');
  for (const [type, value] of [['money', 7_200_000], ['date', '2027-04-15'], ['count', 1_250], ['percent', 62.5], ['boolean', true], ['text', 'Bakery']] as const) {
    expect(parseFactValue(type, formatFactValue(type, value))).toBe(value);
  }
});

describe('a value that somebody typed', () => {
  const read = (type: Parameters<typeof readTypedValue>[0], ...typed: string[]) => typed.map((text) => readTypedValue(type, text));

  it('is taken when all of it is the value', () => {
    expect(read('money', '$34,500,000', '34.5 million', '$34.5M', '34.5 mil', 'USD 950k', '0')).toEqual([34_500_000, 34_500_000, 34_500_000, 34_500_000, 950_000, 0]);
    expect(read('date', '03/01/2027', 'March 1, 2027', '2027-03-01')).toEqual(Array(3).fill('2027-03-01'));
    expect(read('count', '1,250', '12')).toEqual([1_250, 12]);
    expect(read('percent', '62.5%', '62.5')).toEqual([62.5, 62.5]);
    expect(read('boolean', 'Yes', 'n')).toEqual([true, false]);
    expect(read('text', '  Bakery ')).toEqual(['Bakery']);
  });

  it('is refused when only a part of it is', () => {
    expect(read('money', '34,50,000', '34 500 000', '34.500.000', '3 locations at $11,500,000', '(500)', '-5', 'plenty', '')).toEqual(Array(8).fill(null));
    expect(read('date', '02/30/2027', 'around 03/01/2027', 'March 2027')).toEqual([null, null, null]);
    expect(read('count', '12 or 13', '1.5', '-3')).toEqual([null, null, null]);
    expect(read('percent', '120%', 'about 40%')).toEqual([null, null]);
    expect(read('boolean', 'yes, mostly')).toEqual([null]);
    expect(read('text', '   ')).toEqual([null]);
  });
});

describe('who may do what', () => {
  it('leaves decisions to underwriters and the guide to its owners', () => {
    const allowed = (permission: Parameters<typeof can>[1]) => (['assistant', 'underwriter', 'senior_underwriter', 'compliance'] as const).filter((role) => can(role, permission));
    expect(allowed('decision.quote')).toEqual(['underwriter', 'senior_underwriter']);
    expect(allowed('decision.refer')).toEqual(['underwriter']);
    expect(allowed('fact.correct')).toEqual(['assistant', 'underwriter', 'senior_underwriter']);
    expect(allowed('guide.publish')).toEqual(['senior_underwriter', 'compliance']);
    expect(allowed('audit.export')).toHaveLength(4);
  });

  it('limits a quote by the authority of the person', () => {
    const quote = (role: Role, tiv: number | null) => decisionBlockedReason('quote', person(role), { ...READY, tiv });
    expect(quote('underwriter', 20_000_000)).toBeNull();
    expect(quote('underwriter', 20_000_001)).toMatch(/above your \$20\.0M authority/);
    expect(quote('senior_underwriter', 41_600_000)).toBeNull();
    expect(quote('senior_underwriter', 60_000_001)).toMatch(/above senior authority/);
    expect(quote('underwriter', null)).toMatch(/unknown/);
  });

  it('keeps a file for a senior when its value or the guide asks for one', () => {
    const blocked = (type: DecisionType, role: Role, changes = {}) => decisionBlockedReason(type, person(role), { ...READY, ...changes });
    const large = { tiv: 27_400_000 };
    const reserved = { requiredAuthority: 'senior_underwriter' as const };
    for (const type of ['quote', 'decline'] as const) {
      expect(blocked(type, 'underwriter', large)).toBe('Total insured value of $27.4M is above your $20.0M authority. Refer it to a senior underwriter.');
      expect(blocked(type, 'underwriter', reserved)).toBe('The appetite guide asks for senior authority on this file. Refer it to a senior underwriter.');
      expect(blocked(type, 'senior_underwriter', { ...large, ...reserved })).toBeNull();
    }
    expect(blocked('refer', 'underwriter', { ...large, ...reserved })).toBeNull();
    // Nobody may quote it, but a senior may still say no. An unknown value stops a quote, not a decline.
    expect(blocked('decline', 'senior_underwriter', { tiv: 75_000_000 })).toBeNull();
    expect(blocked('decline', 'underwriter', { tiv: null })).toBeNull();
  });

  it('lets only a senior quote what the guide excludes', () => {
    const blocked = (type: DecisionType, role: Role) => decisionBlockedReason(type, person(role), { ...READY, isOutsideAppetite: true });
    expect(blocked('quote', 'underwriter')).toBe('The appetite guide excludes this file. Decline it, or refer it to a senior underwriter for an exception.');
    for (const type of ['decline', 'refer'] as const) expect(blocked(type, 'underwriter')).toBeNull();
    expect(blocked('quote', 'senior_underwriter')).toBeNull();
  });

  it('gives a reason for every refusal', () => {
    for (const type of DECISION_ORDER) {
      expect(decisionBlockedReason(type, person('assistant'), READY)).toBe('Only an underwriter can record this decision.');
      expect(decisionBlockedReason(type, person('compliance'), READY)).toMatch(/read-only/);
      expect(decisionBlockedReason(type, person('underwriter'), { ...READY, status: 'quoted' })).toMatch(/already has a final decision/);
      expect(decisionBlockedReason(type, person('underwriter'), { ...READY, status: 'referred' })).toBeTruthy();
    }
    expect(decisionBlockedReason('quote', person('underwriter'), { ...READY, isStale: true, staleReason: 'The guide changed.' })).toBe('The guide changed.');
    expect(decisionBlockedReason('return_to_assistant', person('underwriter'), { ...READY, isStale: true })).toBeNull();
  });

  it('has no way back from a final decision', () => {
    for (const status of ['received', 'processing', 'needs_info', 'ready', 'referred', 'returned'] as const) {
      expect(canTransition('quoted', status)).toBe(false);
      expect(canTransition('declined', status)).toBe(false);
    }
  });
});

describe('departing from the suggestion', () => {
  const decisions = (suggestion: Parameters<typeof isOverride>[1], role: Role) => (['quote', 'decline', 'refer', 'request_information', 'return_to_assistant'] as DecisionType[]).filter((type) => isOverride(type, suggestion, role));

  it('counts when another outcome was suggested', () => {
    expect(decisions('quote_review', 'underwriter')).toEqual(['decline', 'refer']);
    expect(decisions('consider_decline', 'underwriter')).toEqual(['quote', 'refer']);
    expect(decisions('request_information', 'underwriter')).toEqual(['quote', 'decline', 'refer']);
  });

  it('does not count when a senior decides what was referred, or without a suggestion', () => {
    expect(decisions('consider_referral', 'senior_underwriter')).toEqual([]);
    expect(decisions('consider_referral', 'underwriter')).toEqual(['quote', 'decline']);
    expect(decisions(null, 'underwriter')).toEqual([]);
  });
});
