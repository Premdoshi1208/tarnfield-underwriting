/** What the insured does: is the class of business clear, and are its protections documented? */
import type { Issue } from '../../../shared/domain';
import { classProtection } from '../class-protection';
import { locationNameAndPlace } from '../exposure';
import { classLabel, occupancyConflict } from '../occupancy';
import { closingQuote, formatPercent, joinNames } from '../text';
import type { Detector, Inspection } from './issue';
import { createIssue, issueValue } from './issue';

interface ProtectionCopy {
  title: string;
  /** Title when some of the parts are described. */
  partly: string;
  missing: string;
  brokerAsk: string;
  /** Start of a question about single parts. */
  askAbout: string;
}

const PROTECTIONS: Record<string, ProtectionCopy> = {
  refrigeration_protection: {
    title: 'Refrigeration protection is not documented',
    partly: 'Refrigeration protection is only partly documented',
    missing: 'Nothing on file describes leak detection, automatic shut-off or a maintenance contract for the refrigeration system.',
    brokerAsk: 'Please send details of the refrigeration system: the refrigerant, leak detection, automatic shut-off and the current maintenance contract.',
    askAbout: 'For the refrigeration system, please also describe',
  },
  dust_collection: {
    title: 'Dust collection is not documented',
    partly: 'Dust collection is only partly documented',
    missing: 'Nothing on file describes the dust collection system, its spark detection or a cleaning schedule.',
    brokerAsk: 'Please send details of the dust collection system, including spark detection and the cleaning schedule.',
    askAbout: 'For dust control, please also describe',
  },
};

/** Covers a fact that a published guide edit adds to a rule. */
function protectionCopy(key: string): ProtectionCopy {
  const subject = key.replace(/_/g, ' ');
  return PROTECTIONS[key] ?? {
    title: `Details of ${subject} are not documented`,
    partly: `Details of ${subject} are only partly documented`,
    missing: `Nothing on file describes ${subject}.`,
    brokerAsk: `Please send details of ${subject}.`,
    askAbout: `For ${subject}, please also describe`,
  };
}

const classProtections: Detector = ({ file, context }) => context.guide.rules.flatMap((rule): Issue[] => {
  const protection = rule.check?.id === 'class_fact_required' ? classProtection(rule, file) : null;
  if (protection?.status !== 'missing' && protection?.status !== 'partial') return [];
  const { fact, key } = protection;
  const copy = protectionCopy(key);
  const open = protection.status === 'partial' ? joinNames(fact!.openParts!) : null;
  const answer = fact?.value ? ` The only answer given is ${closingQuote(String(fact.value))}` : '';
  return [createIssue({
    code: `${key}_missing`, kind: 'missing', severity: 'blocking', title: open ? copy.partly : copy.title,
    detail: `The class of business is ${classLabel(file.businessClass!.value)}. ${open ? `Nothing on file describes ${open}.` : copy.missing}${answer}`,
    evidence: fact?.sources ?? [],
    ruleIds: [rule.id],
    brokerAsk: open ? `${copy.askAbout} ${open}.` : copy.brokerAsk,
  })];
});

/** Rules whose answer depends on what the insured does. */
const classRuleIds = ({ context }: Inspection): string[] =>
  context.guide.rules.filter((rule) => rule.check?.id === 'class_fact_required' || (rule.section === 'eligibility' && rule.evaluation === 'judgement')).map((rule) => rule.id);

const unclearClass: Detector = (inspection) => {
  const { file, context } = inspection;
  const { businessClass } = file;
  if (businessClass === null) return [];
  const label = classLabel(businessClass.value);
  const common = { code: 'ambiguous_occupancy', kind: 'uncertain', severity: 'material', ruleIds: classRuleIds(inspection), model: businessClass.model, probability: businessClass.probability } as const;
  const occupancyRefs = file.locations.map((location) => location.sources.occupancy);

  const conflict = occupancyConflict(file.locations, businessClass.value);
  if (conflict !== null) {
    const { location, suggests } = conflict;
    return [createIssue({
      ...common, title: 'Schedule occupancies do not fit the class of business',
      detail: `The documents were classed as ${label}. The schedule describes ${locationNameAndPlace(location)} as "${location.occupancy!.trim()}", which points to ${classLabel(suggests)}. Rules for that class may apply.`,
      values: [issueValue('Class of business', label, businessClass.value, null), issueValue('Schedule of values', location.occupancy!.trim(), location.occupancy, location.sources.occupancy)],
      evidence: [location.sources.occupancy, ...occupancyRefs],
      brokerAsk: `The schedule describes ${locationNameAndPlace(location)} as "${location.occupancy!.trim()}". Please describe the main operations at each location and the share of revenue from each activity.`,
    })];
  }

  // An unclear class only matters when the answer would change which rules apply.
  const inDoubt = context.guide.rules.flatMap((rule) => (rule.check?.id === 'class_fact_required' ? classProtection(rule, file) ?? [] : [])).filter(({ status }) => status === 'class_unclear');
  const other = businessClass.alternatives.find(({ value }) => inDoubt.some(({ classes }) => classes.includes(value)));
  if (!other) return [];
  return [createIssue({
    ...common, title: 'Class of business is not clear',
    detail: `The best match is ${label}, with a probability of ${formatPercent(businessClass.probability * 100)}. It could also be ${classLabel(other.value)}, with ${formatPercent(other.probability * 100)}. The guide asks that class for ${joinNames(inDoubt.filter(({ classes }) => classes.includes(other.value)).map(({ key }) => `details of ${key.replace(/_/g, ' ')}`))}, so a person should confirm the class.`,
    evidence: occupancyRefs,
    brokerAsk: 'Please describe the main operations at each location and the share of revenue from each activity.',
  })];
};

export const operationsDetectors: Detector[] = [classProtections, unclearClass];
