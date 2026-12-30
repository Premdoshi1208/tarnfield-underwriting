/** Protections that the guide asks particular classes of business to document. The issue and the guide finding share this answer. */
import type { Fact, FactKey, GuideRule } from '../../shared/domain';
import type { CaseFile } from '../contracts';
import { factOf, isDocumented } from './facts';
import { listParam, textParam } from './guide-params';
import { occupancyConflict, possibleClasses } from './occupancy';

export interface ClassProtection {
  /** "class_unclear" when the rule might apply but the class of business is missing, doubtful or contradicted. */
  status: 'documented' | 'partial' | 'missing' | 'not_required' | 'class_unclear';
  /** Fact key named by the rule. */
  key: string;
  fact: Fact | null;
  classes: string[];
}

/** Null when the rule does not name its classes and the fact they must document. */
export function classProtection(rule: GuideRule, file: CaseFile): ClassProtection | null {
  const classes = listParam(rule, 'classes');
  const key = textParam(rule, 'fact');
  if (classes.length === 0 || key === null) return null;

  const fact = factOf(file, key as FactKey);
  const { businessClass } = file;
  const answer = (status: ClassProtection['status']): ClassProtection => ({ status, key, fact, classes });
  if (businessClass === null) return answer('class_unclear');
  if (classes.includes(businessClass.value)) return answer(!isDocumented(fact) ? 'missing' : fact?.openParts?.length ? 'partial' : 'documented');

  const suggested = occupancyConflict(file.locations, businessClass.value)?.suggests;
  const mightApply = [...possibleClasses(businessClass), suggested].some((each) => each !== undefined && classes.includes(each));
  return answer(mightApply ? 'class_unclear' : 'not_required');
}
